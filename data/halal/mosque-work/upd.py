import csv,json
rows=json.load(open('rows_geo2.json'))
EXA="https://exa.ai/library/places?q=16302ed3f172acab"
U={ # name-prefix: (verified, add_url, note, coords)
"Cheonan Islamic Center":("yes",EXA,"Google-sourced listing with reviews dated May 2024 (near Cheonan bus terminal)",("36.81191","127.14908")),
"Daejeon Islamic Center":(None,EXA,"Place listing: 266 ratings, open 24h (no dated review found)",("36.36105","127.35465")),
"Masjid Al-Ikhlas Uijeongbu":(None,EXA,"Place listing gives 2F, 19 Simin-ro 132beon-gil; Fri-Sun 24h; 58 ratings (undated)",("37.73698","127.04996")),
"Masjid Faizan-E-Madina Gyeongsan":(None,EXA,"Listed as Gyeongsan Islamic Center, 35 ratings (undated); phone there +82-10-2766-0786",("35.82326","128.75396")),
"Faizan-e-Madina Gimhae Mosque":(None,EXA,"Place listing gives 375 Oe-dong, 63 ratings, phone 010-5947-7189 (undated)",("35.22842","128.86790")),
"Daegu Mosque (Jamia Masjid Usman":("yes","https://exa.ai/library/place/z6vd102clr3","Jamia Masjid Usman Daegu: newest review 2025-10-17",None),
"Musholla An-Nur Sacheon":(None,"https://english.visitkorea.or.kr/svc/contents/infoHtmlView.do?vcontsId=138038","VisitKorea (2020) gives 2F Linnai shop, 36 Samsang-ro (KTO PDF: 66-4) - address conflict",None),
"Al-Ihsan Masjid Chilgok":(None,"https://english.visitkorea.or.kr/svc/contents/infoHtmlView.do?vcontsId=138029","VisitKorea page (2020): 2F",None),
"Gimhae Al-Bukhari Center":(None,"https://english.visitkorea.or.kr/svc/contents/infoHtmlView.do?vcontsId=138096","VisitKorea page (2020)",None),
"COEX":("yes","https://www.coexcenter.com/musalla-prayer-room/; https://www.coex.co.kr/en/visit-coex/amenities/; https://www.halal-navi.com/ar/mosque/starfield-coex-mall-prayer-room-%EC%BD%94%EC%97%91%EC%8A%A4-%EA%B8%B0%EB%8F%84%EC%8B%A4/3rg5j34i92xwqzlv","COEX: 3F near Hall E/Conference Room E, separate men/women; hours 03:00-22:00 (coexcenter) vs 08:30-18:00 (coex.co.kr); Halal Navi checked 2026-09-03",None),
"Lotte World":("yes","https://www.salamkorea.net/208","SalamKorea 2025-01-30: Adventure 3F, wudu; ring bell 2-3 times for staff",None),
"Lotte Department Store Jamsil Avenuel":("yes","https://m.salamkorea.net/209","SalamKorea 2025-01-30: Avenuel 6F, separate men/women, wudu",None),
"Asan Medical Center":("yes","https://hrpc.amc.seoul.kr/gb/lang/facilities/contents/religious.do; https://nm.amc.seoul.kr/asan/mobile.hospitalguide.amenity.religionFacilities.sp","Hospital site: Muslim prayer room 19F East Building, 24h, tel 02-3010-7941",None),
"Seoul National University Hospital":("yes","https://cancer.snuh.org/guide/convenience/internal/list3.do","SNUH site: Muslim prayer room, door code via 02-2072-1817, men/women rooms, wudu",None),
"Samsung Medical Center":(None,"https://www.havehalalwilltravel.com/prayer-places/detail/samsung-medical-centre-prayer-hall-musla-masjid","HHWT listing 'pending verification'",None),
"Hanyang University Seoul Campus":("yes","https://oia.hanyang.ac.kr/notice/1812109","Hanyang OIA notice 2025: prayer room in Engineering Building II (closed 7/25-8/15 for works; alt. Intl Bldg 313)",None),
"Seoul National University":("yes","https://www.reddit.com/r/SNU/comments/1nqq38s/jummah_congregational_prayer/","2025 student post: Jumu'ah room near International Office, dorm prayer space",None),
"Kangwon National University":("yes","https://cms.kangwon.ac.kr/oiaknu/notice.do?articleNo=470043&mode=view","KNU international office notice on Muslim prayer room",None),
"Jeju International Airport":("yes","https://salamjeju.com/en/prayer/jeju-international-airport-prayer-room","Salam Jeju: international departures 2F airside opposite Gate 22, 06:00-23:00, men/women rooms, wudu; not reachable from domestic side",None),
}
DROP={"Lotte World Mall":"duplicate: recent sources (SalamKorea 2025, HHWT) place the Lotte World Tower/Mall prayer room in Avenuel 6F, already listed"}
out=[];dropped=[]
for r in rows:
    if r['name'] in DROP: dropped.append((r['name'],DROP[r['name']])); continue
    r['last_checked']=''
    for k,(v,url,note,co) in U.items():
        if r['name']==k or r['name'].startswith(k):
            if k=="Lotte World" and r['name']!="Lotte World": continue
            if k=="Seoul National University" and r['name']!=k: continue
            if v: r['verified']=v
            r['source_urls']+="; "+url; r['opening_notes']+="; 2026-10-20 check: "+note
            if co and not (r['lat'] and 'building/POI' in r['coord_source']):
                r['lat'],r['lng']=co; r['coord_source']="Exa Places listing coordinates (Google Maps-derived POI)"
    if r['verified']=='no' or not r['lat'] or 'street-level' in r['coord_source']: r['last_checked']='2026-10-20'
    elif any(r['name'].startswith(k) for k in U): r['last_checked']='2026-10-20'
    else: r['last_checked']='2026-10-20 (initial build)'
    out.append(r)
H=list(out[0].keys())
with open('../mosques.csv','w',encoding='utf-8-sig',newline='') as f:
    w=csv.DictWriter(f,H); w.writeheader(); w.writerows(out)
b=lambda r: r['lat'] and ('building/POI' in r['coord_source'] or 'Exa' in r['coord_source'])
print('rows',len(out),'verified',sum(r['verified']=='yes' for r in out),'coords',sum(bool(r['lat']) for r in out),'building',sum(bool(b(r)) for r in out)); print(dropped)
import collections; print(collections.Counter(r['type'] for r in out), collections.Counter((r['type'],r['verified']) for r in out))
