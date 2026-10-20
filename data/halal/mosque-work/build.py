import csv,json,collections
from data import *; from pr import P
VB="https://www.visitbusan.net/en/index.do?menuCd=DOM_000000303012005000"
DENDI="https://korea.dendi.id/tempat-ibadah"
geo=json.load(open('geo.json'))
rows=[]
def coord(a):
    g=geo.get(a)
    if g and 'lat' in g:
        prec="building/POI" if g.get('class') not in('highway',) else "street-level only, approximate"
        return g['lat'][:9],g['lon'][:10],f"Nominatim/OSM geocode of address_en ({prec}); matched: {g.get('display_name','')[:80]}"
    return "","","not geocoded (Nominatim found no match)"
for (n,t,c,d,ko,en,ph,no,src,v) in M:
    kmf=any('koreaislam' in s for s in src)
    if not kmf: ko=""   # no Korean-language source for these; not transliterating
    if 'Noksan' in n or 'Faizan-e-Madina Center Busan' in n: src=src+[VB]; v="yes"
    la,lo,cs=coord(en)
    rows.append([n,t,c,d,ko,en,ph,la,lo,cs,no,"; ".join(src),v])
VBNAMES={"Youngsan University (Haeundae campus)":"VisitBusan: YSU Islamic Center, room H7002, B1 student dormitory","Gimhae International Airport":"VisitBusan: 3F, west side of passenger terminal"}
for (n,c,d,en,ph,h,cat) in P:
    src=[KTO,KHP]; v="no"; note=f"{cat}; KTO 2021 hours: {h}" if h else f"{cat}"
    if 'Incheon Airport' in n: src=[ITOUR,KTO]; v="yes"
    if n in('Holiday Inn Incheon Songdo','Best Western Harbor Park Hotel','Paradise City Hotel & Resort'): src.append(ITOUR); v="yes"
    if n in('COEX','Lotte World','Lotte World Mall'): src.append(VS)
    if n in VBNAMES: src.append(VB); v="yes"; note+="; "+VBNAMES[n]
    if 'Hotel' in n or cat in('hotel','guesthouse'): note+="; hotel prayer rooms/mats usually for guests, call ahead"
    note+="; KTO: temporary rooms may close without notice"
    la,lo,cs=coord(en)
    rows.append([n,"prayer room",c,d,"",en,ph,la,lo,cs,note,"; ".join(src),v])
extra=[
("PNU Islamic Center (Pusan National University)","prayer room","Busan","Geumjeong-gu","","#906, Ungbigwan Dormitory A, Pusan National University, 2, Busandaehak-ro 63beon-gil, Geumjeong-gu, Busan","","university; multi-national users",[VB],"yes"),
("Baab-al-Salaam Jeonggwan Islamic Center","mosque","Busan","Gijang-gun","","2F, 829, Jeonggwan-ro, Gijang-gun, Busan","","community musalla",[VB],"yes"),
("PKNU Islamic Center (Pukyong National University)","prayer room","Busan","Nam-gu","","Muslim Prayer Room, Pukyong National University, 45, Yongso-ro, Nam-gu, Busan","","university",[VB],"yes"),
("Silla University Islamic Center","prayer room","Busan","Sasang-gu","","Global Center, 140, Baegyang-daero 700beon-gil, Sasang-gu, Busan","","university",[VB],"yes"),
("Jangnim Islamic Center","mosque","Busan","Saha-gu","","3F, 153, Jangnim-ro, Saha-gu, Busan","","community musalla",[VB],"yes"),
("Masjid Noor Seoul","mosque","Seoul","Gwangjin-gu","서울 광진구 군자동 195-18","195-18 Gunja-dong, Gwangjin-gu, Seoul","010-9715-6076","Student-led masjid (Sejong/Konkuk/Hanyang students); 5 daily prayers, Jumu'ah 13:00",["https://seoul.noor-masjid.org/"],"yes"),
("Masjid Al-Falah IKMI (Indonesian community)","mosque","Seoul","Yeongdeungpo-gu","서울 영등포구 신길로60다길 21","21, Singil-ro 60da-gil, Yeongdeungpo-gu, Seoul","","Founded 2000 by IKMI; Jumu'ah ~13:00",[DENDI],"no"),
("Al-Madina Mosque Suwon","mosque","Suwon","Paldal-gu","","Basement, 61, Sehwa-ro 128beon-gil, Paldal-gu, Suwon-si, Gyeonggi-do","","Basement musalla near Suwon Station",[DENDI],"no"),
("Rahman Masjid Suwon (Yeongtong)","mosque","Suwon","Yeongtong-gu","","6F, 50, Yeongil-ro 6beon-gil, Yeongtong-gu, Suwon-si, Gyeonggi-do","","6th-floor musalla",[DENDI],"no"),
("Pyeongtaek Masjid","mosque","Pyeongtaek","","","19, Jungang(-ro?), Pyeongtaek-si (Halal Navi gives only '19,jungang'; 8-min walk from Pyeongtaek Station)","010-3140-1461","Halal Navi info last checked 2026-08-25; exact address needs confirming",["https://www.halal-navi.com/ar/mosque/pyeongtaek-masjid/e6l9jgzipz5w0qd4"],"no"),
("Sinchon Masjid & Islamic Center","mosque","Seoul","Mapo-gu","","20, Sinchon-ro 24an-gil, Mapo-gu, Seoul","","Community musalla near Yonsei/Sogang/Ewha; reported by masjid4all via korea.dendi.id only",[DENDI],"no"),
("Lotte Department Store Main (Myeongdong)","prayer room","Seoul","Jung-gu","","81, Namdaemun-ro, Jung-gu, Seoul","","Community guides say prayer room on store floors (floor varies by source: 6F); confirm at info desk",[DENDI,"https://halalspy.com/halal-food-guide/asia/myeongdong/"],"no"),
]
import urllib.request,urllib.parse,time
for (n,t,c,d,ko,en,ph,no,src,v) in extra:
    la=lo="";cs="not geocoded"
    if 'Pyeongtaek' not in n:
        g=geo.get(en)
        if g is None and en not in geo:
            q=en.split(', ',1)[1] if en.split(',')[0].strip().startswith(('#','Basement','6F','2F','3F','Muslim','Global')) else en
            try:
                r=json.load(urllib.request.urlopen(urllib.request.Request("https://nominatim.openstreetmap.org/search?"+urllib.parse.urlencode({"q":q+", South Korea","format":"json","limit":1}),headers={"User-Agent":"mehnatkash-halal-map/1.0"}),timeout=20))
                geo[en]=r[0] if r else None
            except Exception: geo[en]=None
            time.sleep(1.1)
        la,lo,cs=coord(en)
    rows.append([n,t,c,d,ko,en,ph,la,lo,cs,no,"; ".join(src),v])
json.dump(geo,open('geo.json','w'),ensure_ascii=False)
H="name,type,city,district,address_ko,address_en,phone,lat,lng,coord_source,opening_notes,source_urls,verified".split(',')
with open('../mosques.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.writer(f); w.writerow(H); w.writerows(rows)
print(len(rows)); print(collections.Counter(r[1] for r in rows)); print(collections.Counter(r[12] for r in rows))
print(collections.Counter((r[1]) for r in rows if r[7]), "geocoded", sum(1 for r in rows if r[7]), "street-level", sum(1 for r in rows if 'street-level' in r[9]))
cc=collections.Counter(r[2] for r in rows); print(sorted(cc.items(),key=lambda x:-x[1]))
mc=collections.Counter(r[2] for r in rows if r[1]=='mosque'); print('mosques',sorted(mc.items(),key=lambda x:-x[1]))
