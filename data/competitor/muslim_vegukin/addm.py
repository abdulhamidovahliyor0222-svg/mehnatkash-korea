import csv,sys,os
f='mosques-leads.csv'
rows=list(csv.DictReader(open(f))) if os.path.exists(f) else []
keys={(r['name'],r['address']) for r in rows}
for line in sys.stdin:
    if not line.strip(): continue
    cat,city,name,addr,phone=[x.strip() for x in line.rstrip('\n').split('|')]
    if (name,addr) in keys: continue
    keys.add((name,addr)); rows.append(dict(name=name,category=cat,city=city,address=addr,phone=phone))
w=csv.DictWriter(open(f,'w',newline=''),fieldnames=['name','category','city','address','phone']); w.writeheader(); w.writerows(rows); print(len(rows))
