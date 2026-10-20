import csv,sys,os
f='places.csv'
rows=[]
if os.path.exists(f):
    rows=[r for r in csv.DictReader(open(f)) if r['name']!='Mechta oshxonasi']
keys={(r['name'],r['address']) for r in rows}
for line in sys.stdin:
    line=line.rstrip('\n')
    if not line.strip(): continue
    p=line.split('|')
    # category|city|name|address|phone|rating|dist
    cat,city,name,addr,phone,rating,dist=[x.strip() for x in p]
    if (name,addr) in keys: continue
    keys.add((name,addr))
    rows.append(dict(name=name,category=cat,city=city,address=addr,phone=phone,map_link='KakaoMap/NaverMap buttons in bot (URL not exposed)',halal_status='not stated (bot listing)',rating=rating,notes='query city: '+city+'; distance from query point '+dist))
w=csv.DictWriter(open(f,'w',newline=''),fieldnames='name,category,city,address,phone,map_link,halal_status,rating,notes'.split(','))
w.writeheader(); w.writerows(rows); print(len(rows))
