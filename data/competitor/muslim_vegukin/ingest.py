import csv,sys,json,re
city=sys.argv[1]
data=json.load(sys.stdin)
f='places.csv'
rows=list(csv.DictReader(open(f)))
keys={(r['name'],r['address']) for r in rows}
new=0
for label,name,addr,tel,sh in data:
    if (name,addr) in keys: continue
    keys.add((name,addr))
    m=re.match(r'^(\d)\s*-',label); rating=m.group(1) if m else ''
    d=re.search(r'([\d.]+) km$',label); dist=d.group(1) if d else ''
    tel='' if tel.startswith('Raqam') else tel
    cat='cafe' if re.search(r'cafe|kafe|coffee|kofe',name,re.I) else 'restaurant'
    rows.append(dict(name=name,category=cat,city=city,address=addr,phone=tel,map_link='KakaoMap/NaverMap buttons in bot (URL not exposed)',halal_status='not stated (bot listing)',rating=rating,notes=f'query city: {city}; bot city: {sh}; distance from query point {dist} km'))
    new+=1
w=csv.DictWriter(open(f,'w',newline=''),fieldnames='name,category,city,address,phone,map_link,halal_status,rating,notes'.split(','))
w.writeheader();w.writerows(rows)
print(city,'new',new,'total',len(rows))
