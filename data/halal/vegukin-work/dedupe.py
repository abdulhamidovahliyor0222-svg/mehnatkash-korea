import csv,re,json,sys
def rd(p): return list(csv.DictReader(open(p,encoding='utf-8-sig')))
def nn(s):
    s=(s or '').lower(); s=re.sub(r'\(.*?\)','',s) if re.sub(r'\(.*?\)','',s).strip() else s
    return re.sub(r'[^0-9a-z가-힣]','',s)
def ph(s): d=re.sub(r'\D','',s or ''); return d if len(d)>=9 else ''
def ad(s):
    s=(s or '').replace('특별시','').replace('광역시','').replace('특별자치도','').replace('특별자치시','')
    s=re.sub(r'(서울|부산|인천|대구|광주|대전|울산|경기도|경기|제주)(시)?','',s)
    s=re.sub(r'[,\s]','',s); m=re.search(r'([가-힣0-9]+(로|길)[0-9가-힣]*?(번길)?)([0-9]+(-[0-9]+)?)',s)
    return (m.group(1)+m.group(4)) if m else ''
def area(a):
    a=(a or '').replace('서울시','서울')
    t=re.findall(r'([가-힣]+?)(?:특별시|광역시|특별자치시|특별자치도|시|군|구)?\s',a+' ')
    toks=[x for x in re.split(r'\s+',a) if x]
    m=[x for x in toks[:3]]
    return set(re.sub(r'(특별시|광역시|특별자치도|특별자치시|시|군|구|도)$','',x) for x in m[1:3] if re.search(r'(시|군|구)$',x))
def same_area(a,e):
    ea=' '.join(v for k,v in e.items() if k.startswith('address'))
    A=area(a); return bool(A) and all(x in ea for x in A)
ex=[]
for r in rd('halal/agee-halal-deep.csv'):
    ex.append(('food',r['name_latin']+' / '+r['name_korean'],[nn(r['name_latin']),nn(r['name_korean'])],ph(r['phone']),ad(r['address_ko']),r))
for r in rd('halal/places-final.csv'):
    nm=r['name']; parts=re.split(r'[()]',nm)
    ex.append(('food',nm,[nn(p) for p in parts if nn(p)]+[nn(nm)],ph(r['phone']),ad(r['address']),r))
for r in rd('halal/mosques.csv'):
    nm=r['name']; parts=re.split(r'[()]',nm)
    ex.append(('mosque',nm,[nn(p) for p in parts if nn(p)],ph(r['phone']),ad(r['address_ko']),r))
out=[]
for kind,f in [('food','competitor/muslim_vegukin/places.csv'),('mosque','competitor/muslim_vegukin/mosques-leads.csv')]:
    for r in rd(f):
        n=nn(r['name']); parts=[nn(p) for p in re.split(r'[()]',r['name']) if len(nn(p))>=3]
        p=ph(r['phone']); a=ad(r['address']); hit=None;why=''
        for e in ex:
            if p and p==e[3]: hit=e;why='phone';break
        if not hit:
            for e in ex:
                if any(x and len(x)>=4 and x in e[2] for x in parts) and same_area(r['address'],e[5]): hit=e;why='name';break
        if not hit and a:
            for e in ex:
                if a==e[4] and e[0]==kind: hit=e;why='addr';break
        out.append(dict(kind=kind,lead=r['name'],city=r['city'],address=r['address'],phone=r['phone'],dup=hit[1] if hit else '',why=why,cat=r['category']))
json.dump(out,open('halal/vegukin-work/dedupe.json','w'),ensure_ascii=False,indent=0)
for o in out: print(o['kind'][0],o['why'] or 'NEW','|',o['lead'],'|',o['city'],'|',o['address'],'|',o['phone'],'=>',o['dup'])
