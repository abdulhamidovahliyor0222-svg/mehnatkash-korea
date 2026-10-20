import json,re,time,urllib.request,urllib.parse,os
from data import M; from pr import P
cache=json.load(open('geo.json')) if os.path.exists('geo.json') else {}
addrs=[m[5] for m in M]+[p[3] for p in P]
def clean(a):
    a=re.sub(r'^(#\d+\s*[^,]*,|\d+F,|\d+F Avenuel,|1F,|2F,|3F,|6F,|21F,)\s*','',a); a=re.sub(r'^\d+F[^,]*,\s*','',a)
    return a+", South Korea"
for a in addrs:
    if a in cache: continue
    q=clean(a)
    u="https://nominatim.openstreetmap.org/search?"+urllib.parse.urlencode({"q":q,"format":"json","limit":1,"countrycodes":"kr"})
    try:
        r=json.load(urllib.request.urlopen(urllib.request.Request(u,headers={"User-Agent":"mehnatkash-halal-map/1.0 (research)"}),timeout=20))
        cache[a]=r[0] if r else None
    except Exception as e: cache[a]={"err":str(e)}
    json.dump(cache,open('geo.json','w'),ensure_ascii=False); time.sleep(1.1)
print(sum(1 for v in cache.values() if v and 'lat' in v),len(cache))
