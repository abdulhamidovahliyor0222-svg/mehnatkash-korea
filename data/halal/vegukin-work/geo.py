import csv,re,requests,time
P='../vegukin-verified.csv'
R=list(csv.DictReader(open(P,encoding='utf-8-sig'))); cols=list(R[0].keys())
S=requests.Session();S.headers['User-Agent']='mehnatkash-korea-research/1.0 (geocode)'
def clean(a):
    a=re.sub(r'\(.*?\)','',a).split(',')[0]
    a=re.sub(r'\s(\d+층|B\d+\S*|지하\S*|\d+F|\S*\d+호|상가).*','',a)
    a=re.sub(r'(로|길)\s*(\d+)\s*번길','\\1\\2번길',a); a=re.sub(r'(\d+번길)(\d)','\\1 \\2',a)
    a=re.sub(r'(로|길)(\d+(-\d+)?)$','\\1 \\2',a.strip())
    return a.strip()
def variants(r):
    a=clean(r['address_ko']); v=[a]
    v.append(re.sub(r'\s\d+(-\d+)?$','',a))  # street only
    v.append(r['name']+' '+r['city'])
    return v
def keys(r):
    a=r['address_ko']; t=[x for x in re.split(r'\s+',a) if re.search(r'(시|군|구|읍|면|동)$',x)]
    return [re.sub(r'(특별시|광역시|특별자치도|시|군|구)$','',x) for x in t[:2]] or [r['city']]
def nomi(q):
    try:
        j=S.get('https://nominatim.openstreetmap.org/search',params={'q':q,'format':'jsonv2','countrycodes':'kr','limit':3,'addressdetails':1},timeout=20).json()
    except Exception: j=[]
    time.sleep(1.1)
    return [(float(x['lat']),float(x['lon']),x['display_name'],x.get('address',{}).get('house_number',''),x.get('addresstype','')) for x in j]
def pho(q):
    try: j=S.get('https://photon.komoot.io/api/',params={'q':q,'limit':3,'lang':'default'},timeout=20).json()['features']
    except Exception: j=[]
    time.sleep(0.6)
    out=[]
    for f in j:
        p=f['properties']; c=f['geometry']['coordinates']
        if p.get('countrycode')!='KR': continue
        out.append((c[1],c[0],' '.join(str(p.get(k,'')) for k in ['name','housenumber','street','locality','district','city','county','state']),p.get('housenumber',''),p.get('type','')))
    return out
res={}
for r in R:
    if r['duplicate_of'] or r['lat']: continue
    K=keys(r); got=None
    for i,q in enumerate(variants(r)):
        num=(re.findall(r'\d+(?:-\d+)?$',q) or [''])[0]
        for name,fn in (('Nominatim',nomi),('Photon',pho)):
            for la,ln,disp,hn,typ in fn(q):
                if not all(k in disp for k in K if len(k)>=1): continue
                if i==0 and num and (hn==num or re.search(r'(^|\D)'+re.escape(num)+r'(\D|$)',disp)): prec='house'
                elif i==2:
                    prec='house (name+city POI match)' if r['name'].split()[0][:3].lower() in disp.lower() else None
                    if not prec: continue
                elif typ in('street','road') or i==1 or (i==0): prec='street'
                else: prec='district'
                got=(la,ln,f'{name} geocode of "{q}" ({prec})',prec);break
            if got: break
        if got: break
    if got:
        r['lat'],r['lng'],r['coord_source']=f'{got[0]:.6f}',f'{got[1]:.6f}',got[2]
    print(r['kind'],r['name'],'|',r['address_ko'],'=>',got and got[2])
with open(P,'w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,cols);w.writeheader();w.writerows(R)
