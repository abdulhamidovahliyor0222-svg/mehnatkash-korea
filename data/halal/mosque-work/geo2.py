import csv,json,re,time,urllib.request,urllib.parse,os
rows=list(csv.DictReader(open('../mosques.csv',encoding='utf-8-sig')))
cache=json.load(open('geo2.json')) if os.path.exists('geo2.json') else {}
UA={"User-Agent":"mehnatkash-halal-map/1.0 (research)"}
def get(u):
    if u in cache: return cache[u]
    try: r=json.load(urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=20))
    except Exception as e: r={"err":str(e)}
    cache[u]=r; json.dump(cache,open('geo2.json','w'),ensure_ascii=False); time.sleep(1.1); return r
def nom(q): return get("https://nominatim.openstreetmap.org/search?"+urllib.parse.urlencode({"q":q,"format":"json","limit":1,"countrycodes":"kr"}))
def photon(q): return get("https://photon.komoot.io/api/?"+urllib.parse.urlencode({"q":q,"limit":1}))
def city_ok(lat,lng): return 33<lat<38.7 and 124.5<lng<131
for r in rows:
    if r['lat'] and 'building/POI' in r['coord_source']: continue
    base=re.sub(r'\(.*?\)','',r['name']).strip()
    tries=[]
    if r['address_ko']: tries.append(('Nominatim (Korean address)',re.sub(r'\s*\d+층.*|\s*\(.*','',r['address_ko'])))
    tries.append(('Nominatim (venue name)',base+", "+r['city']))
    got=None
    for lab,q in tries:
        res=nom(q)
        if isinstance(res,list) and res:
            g=res[0]
            if g.get('class')!='highway' and city_ok(float(g['lat']),float(g['lon'])): got=(g['lat'],g['lon'],f"{lab}: building/POI; matched {g.get('display_name','')[:80]}"); break
    if not got:
        res=photon(base+" "+r['city']+" Korea")
        fs=res.get('features') if isinstance(res,dict) else None
        if fs:
            f=fs[0];p=f['properties'];lng,lat=f['geometry']['coordinates']
            if p.get('countrycode')=='KR' and p.get('osm_key')!='highway' and city_ok(lat,lng) and r['city'].split()[0].lower() in json.dumps(p,ensure_ascii=False).lower():
                got=(str(lat),str(lng),f"Photon/OSM (venue name): building/POI; matched {p.get('name','')} {p.get('city','')}")
    if got: r['lat'],r['lng'],r['coord_source']=got[0][:9],got[1][:10],got[2]
json.dump(rows,open('rows_geo2.json','w'),ensure_ascii=False)
print("with coords",sum(1 for r in rows if r['lat']),"building",sum(1 for r in rows if r['lat'] and 'building/POI' in r['coord_source']))
