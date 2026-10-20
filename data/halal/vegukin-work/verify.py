import json,re,requests,time,concurrent.futures as cf
D=json.load(open('dedupe.json'))
OV={'Kervan turk oshxonasi':'Kervan (Itaewon Branch) / 케르반 레스토랑 이태원','Vodiy somsa somsaxonasi':'','Hello India':'','Masjid Bahrul Hidayah':''}
for d in D:
    if d['lead'] in OV and (d['lead']!='Hello India' or d['city']=='Busan'): d['dup']=OV[d['lead']]
S=requests.Session();S.headers['User-Agent']='Mozilla/5.0'
def dc(q):
    for i in range(3):
        try:
            r=S.post('https://im.diningcode.com/API/isearch/',data={'query':q,'page':1,'size':20},timeout=20)
            return r.json()['result_data'].get('poi_section',{}).get('list',[]) or []
        except Exception: time.sleep(2)
    return []
def core(a):
    a=re.sub(r'\(.*?\)','',a); a=a.split(',')[0]
    m=re.search(r'([가-힣0-9.]+(?:로|길)(?:\s*[0-9]+\s*번길)?)\s*([0-9]+(?:-[0-9]+)?)',a)
    if m: return re.sub(r'\s','',m.group(1)),m.group(2),'road'
    m=re.search(r'([가-힣0-9]+(?:동|리|가))\s*([0-9]+(?:-[0-9]+)?)',a)
    if m: return m.group(1),m.group(2),'jibun'
    return None
FOR=r'우즈벡|우즈베키|케밥|할랄|터키|튀르키예|인도|파키스탄|아랍|중동|중앙아시아|러시아|카자흐|키르기|타지크|투르크|위구르|네팔|방글라|인도네시아|말레이|이슬람|사마르|타슈켄트|아시아음식|양고기|샤슬릭|삼사|세계음식'
def sigungu(a):
    t=[x for x in re.split(r'\s+',a) if re.search(r'(시|군|구)$',x)]
    return t[:2]
def work(d):
    if d['dup']: return d
    a=d['address']; c=core(a); sg=sigungu(a)
    qs=[]
    if c: qs.append(' '.join(sg[-1:])+' '+c[0]+' '+c[1])
    qs.append(re.sub(r'\(.*?\)','',d['lead']).strip()+' '+(sg[0] if sg else ''))
    best=None
    for q in qs:
        for p in dc(q):
            pa=(p.get('road_addr') or '')+' | '+(p.get('addr') or '')
            pan=re.sub(r'\s','',pa)
            addr_ok = c and (c[0]+c[1]) in pan and re.search(r'(?<![0-9-])'+re.escape(c[1]),pa) is not None
            cat=(p.get('category') or '')+' '+p['nm']+' '+' '.join(k['term'] for k in p.get('keyword') or [])
            foreign=re.search(FOR,cat) is not None
            if addr_ok and (foreign or True):
                sc=2+foreign
                if not best or sc>best[0]: best=(sc,p,q)
        if best and best[0]>=3: break
    d['dc']=best[1] if best else None; d['dc_foreign']=bool(best and best[0]>=3)
    return d
with cf.ThreadPoolExecutor(6) as ex: D=list(ex.map(work,D))
json.dump(D,open('verify.json','w'),ensure_ascii=False,indent=0)
for d in D:
    if d['dup']: continue
    p=d['dc']
    print(d['kind'][0],d['lead'],'|',d['address'],'=>',(p['nm'],p.get('branch'),p.get('category'),p.get('open_status'),d['dc_foreign'],[k['term'] for k in p.get('keyword') or []][:5]) if p else None)
