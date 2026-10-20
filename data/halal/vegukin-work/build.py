import json,csv,re,requests,time
D=json.load(open('verify3.json'))
def rd(p): return list(csv.DictReader(open('../'+p,encoding='utf-8-sig')))
EX={}
for r in rd('agee-halal-deep.csv'): EX[r['name_latin']+' / '+r['name_korean']]=dict(name=(r['name_korean'] if r['name_korean']!='unverified' else r['name_latin']),city=r['city'],district=r['district'],address_ko=r['address_ko'],lat='',lng='',src='agee-halal-deep.csv: '+r['halal_status'])
for r in rd('places-final.csv'): EX[r['name']]=dict(name=r['name'],city=r['city'],district=r['district'],address_ko=r['address'],lat=r['lat'],lng=r['lng'],src='places-final.csv: '+r['halal_status'])
for r in rd('mosques.csv'): EX[r['name']]=dict(name=r['name'],city=r['city'],district=r['district'],address_ko=r['address_ko'],lat=r['lat'],lng=r['lng'],src='mosques.csv: verified='+r['verified'])
SELF={'Hoji bobo restorani','Adana Kebab','Chayxana oshxonasi'}
M={ # mosque evidence: status, url, lat,lng, coord_source
'Sinchon Masjid and Islamic Center':('self-declared','https://localkorea.net/b/sinchon-masjid-and-islamic-center-mapo; https://prayersconnect.com/mosques/41048192-sinchon-masjid-islamic-center-mapo-gu-seoul-south-korea','37.555545','126.942549','exa.ai place listing (Google-derived)'),
'Al-Falah islamic mosque':('self-declared','https://pray.zone/yeongdeungpo-district/mosques/masjid-al-falah-seoul; https://www.zabihah.com/mosques/0f2f129d-8761-4253-bf80-fdde52a42c4e/masjid-al-falah-singil-ro-60da-gil-seoul',None,None,None),
'Masjid Noor':('self-declared','https://www.havehalalwilltravel.com/prayer-places/detail/masjid-noor-sejong-university; https://prayersconnect.com/mosques/41039939-masjid-noor-gwangjin-gu-seoul-south-korea',None,None,None),
'Masjid al-Aqso':('self-declared','https://pray.zone/busan/mosques (lists Masjid Al-Aqsa, Nam-gu)',None,None,None),
'Masjid Bahrul Hidayah':('self-declared','https://pray.zone/busan/mosques (lists Masjid Bahrul Hidayah, Jung-gu)',None,None,None),
'Masjid Hidayatullah':('self-declared','https://pray.zone/busan/mosques (lists Masjid Hidayatullah Jangnim, Saha-gu)',None,None,None),
'Al-Madina Masjid':('self-declared','https://pray.zone/saha-gu/mosques/al-madina-masjid-busan (listed at 장림동 349-29)','35.079905','128.970235','pray.zone/exa listing (Google-derived; listed address 장림동 349-29)'),
'Asrafia':('self-declared','https://www.havehalalwilltravel.com/prayer-places/detail/al-ashrafia-mosque (reviews Dec 2025)',None,None,None),
'Baitul Mamur South East Masjid':('self-declared','https://pray.zone/namdong-gu/mosques/baitul-mamur-masjidnamdongkorea','37.4077','126.6925','pray.zone listing (4-decimal, approx)'),
'Jeongwang Islamic Center':('self-declared','https://exa.ai/library/place/yrc8ph9yxdy (listed at 큰솔로46번길 28-1)','37.326899','126.760503','exa.ai place listing (Google-derived)'),
'Al Madina Masjid Minhaj Islamic Center Sihwa':('self-declared','https://exa.ai/library/place/5h7ftt6m6qg (listed at 경기과기대로 146)','37.32881','126.728467','exa.ai place listing (Google-derived; address differs from lead)'),
}
S=requests.Session();S.headers['User-Agent']='mehnatkash-korea-research/1.0'
def photon(a):
    a2=re.sub(r'\(.*?\)','',a).split(',')[0]; a2=re.sub(r'\s(\d+층|B\d+층|지하\S*|\d+F|\S*호)\b.*','',a2)
    try:
        r=S.get('https://photon.komoot.io/api/',params={'q':a2,'limit':1},timeout=20).json()['features']
    except Exception: return None
    time.sleep(0.5)
    if not r: return None
    p=r[0]['properties'];c=r[0]['geometry']['coordinates']
    hn=p.get('housenumber','');st=p.get('street','') or p.get('name','')
    num=re.findall(r'\d+(?:-\d+)?',a2)
    ok=hn and num and hn==num[-1]
    stmatch=st and re.sub(r'\s','',st) in re.sub(r'\s','',a2)
    if not (ok or stmatch): return None
    return (f"{c[1]:.6f}",f"{c[0]:.6f}",'Photon/OSM geocode of address_ko ('+('house-number match' if ok else 'street-level only, approximate')+')')
def dist(a):
    m=re.search(r'\s([가-힣]+(?:구|군))\s',' '+a+' ')
    if m: return m.group(1)
    m=re.search(r'\s([가-힣]+시)\s',' '+a+' ',)
    return ''
def city(d):
    m=re.search(r'address in ([A-Za-z]+)',d['city'])
    return m.group(1) if m else re.sub(r'\s*\(.*','',d['city'])
rows=[]
for d in D:
    r=dict(lead_name=d['lead'],kind=d['kind'],duplicate_of=d['dup'],last_checked='2026-10-20')
    if d['dup']:
        e=EX[d['dup']]
        r.update(name=e['name'],city=e['city'],district=e['district'],address_ko=e['address_ko'],lat=e['lat'],lng=e['lng'],coord_source='existing row' if e['lat'] else '',status='',source_url='existing: '+e['src'])
        rows.append(r);continue
    p=d.get('dc')
    r.update(city=city(d),district=dist(d['address']))
    if p:
        r.update(name=p['nm']+(' '+p['branch'] if p.get('branch') else ''),address_ko=p.get('road_addr') or d['address'],lat=f"{p['lat']:.6f}",lng=f"{p['lng']:.6f}",coord_source='Diningcode listing',
                 status='self-declared' if d['lead'] in SELF else 'unconfirmed',source_url=d['url']+' (open_status: '+(p.get('open_status') or '')+')')
    else:
        r.update(name=d['lead'],address_ko=d['address'],status='unconfirmed',source_url='')
        if d['kind']=='mosque' and d['lead'] in M:
            st,u,la,ln,cs=M[d['lead']]; r.update(status=st,source_url=u)
            if la: r.update(lat=la,lng=ln,coord_source=cs)
        if not r.get('lat'):
            g=photon(d['address'])
            if g: r.update(lat=g[0],lng=g[1],coord_source=g[2])
            else: r.update(lat='',lng='',coord_source='')
    rows.append(r)
cols='lead_name,kind,duplicate_of,name,city,district,address_ko,lat,lng,coord_source,status,source_url,last_checked'.split(',')
with open('../vegukin-verified.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,cols);w.writeheader();[w.writerow({k:r.get(k,'') for k in cols}) for r in rows]
import collections
for k in ['food','mosque']:
    R=[r for r in rows if r['kind']==k]
    print(k,len(R),'dups',sum(1 for r in R if r['duplicate_of']),collections.Counter(r['status'] for r in R if not r['duplicate_of']),'coords',sum(1 for r in R if not r['duplicate_of'] and r['lat']), 'dc-open', sum(1 for r in R if 'Diningcode' in r['coord_source']))
print(collections.Counter(r['city'] for r in rows if not r['duplicate_of'] and r['status']=='self-declared'))
print(collections.Counter(r['city'] for r in rows if not r['duplicate_of'] and r['coord_source']=='Diningcode listing'))
