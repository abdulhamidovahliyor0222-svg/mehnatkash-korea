# Builds public/halal-map/places.json (restaurants + mosques) for the Mini App. Geocodes with OSM Nominatim (1 req/s, cached in data/halal/geocode-cache.json).
import csv, json, re, time, urllib.parse, urllib.request, os, collections
UA = "MehnatkashKoreaHalalMap/1.0 (+https://t.me/mehnatkash_korea_bot)"
CACHE_F = 'data/halal/geocode-cache.json'
cache = json.load(open(CACHE_F)) if os.path.exists(CACHE_F) else {}
def nomi(q):
    if q in cache: return cache[q]
    time.sleep(1.1)
    try:
        req = urllib.request.Request("https://nominatim.openstreetmap.org/search?format=json&countrycodes=kr&limit=1&q=" + urllib.parse.quote(q), headers={"User-Agent": UA})
        r = json.load(urllib.request.urlopen(req, timeout=20))
        cache[q] = [float(r[0]['lat']), float(r[0]['lon'])] if r else None
    except Exception as e: print('geo err', q, e); return None
    json.dump(cache, open(CACHE_F, 'w'), ensure_ascii=False)
    return cache[q]
def geocode(addr):
    a = re.sub(r'\s*\(.*?\)', '', addr or '').strip()
    a1 = re.sub(r'\s+(지하|B)?\d+(-\d+)?층.*$|,.*$', '', a).strip()
    a2 = re.sub(r'^(서울특별시|서울시|서울|부산광역시|부산|인천광역시|인천|대구광역시|대구|광주광역시|대전광역시|울산광역시|경기도|강원특별자치도|강원도|충청남도|충남|충청북도|전북특별자치도|전라북도|전라남도|경상북도|경상남도|경남|제주특별자치도|제주도)\s+', '', a1)
    a3 = re.sub(r'(로|길)(\d)', r'\1 \2', a1)
    for q, prec in [(a1, 'address'), (a2, 'address'), (a3, 'address'), (re.sub(r'\s+\d+(-\d+)?$', '', a1), 'street')]:
        if q and (g := nomi(q)): return g, prec
    return None, None
STRICT = {'KTO halal-certified': 'certified', 'KTO self-certified': 'self-certified', 'self-declared': 'self-declared', 'self-declared (Halal Navi)': 'self-declared', 'Halal Navi: halal': 'self-declared'}
BAD_VER = re.compile(r'영업 종료|name match only', re.I)
TYPE = {'kebab shop': 'kiosk', 'kiosk': 'kiosk', 'mart': 'market', 'bakery': 'cafe', 'cafe': 'cafe'}
CU = [('우즈베키스탄', 'Uzbek'), ('러시아', 'Uzbek/Russian'), ('카자흐', 'Central Asian'), ('케밥', 'Turkish/kebab'), ('튀르키예', 'Turkish/kebab'), ('터키', 'Turkish/kebab'), ('인도', 'Indian/Pakistani'), ('파키스탄', 'Indian/Pakistani'), ('네팔', 'Indian/Pakistani'), ('방글라', 'Indian/Pakistani'), ('아랍', 'Arab'), ('중동', 'Arab'), ('후무스', 'Arab'), ('인도네시아', 'Indonesian/Malay'), ('말레이', 'Indonesian/Malay'), ('베트남', 'Asian'), ('태국', 'Asian'), ('한식', 'Korean'), ('양고기', 'Lamb/BBQ'), ('카페', 'Cafe'), ('디저트', 'Cafe')]
def cuisine(c):
    for k, e in CU:
        if k in (c or ''): return e
    for e in ['Uzbek', 'Central Asian', 'Turkish', 'kebab', 'Indian', 'Pakistani', 'Arab', 'Korean', 'Indonesian']:
        if e.lower() in (c or '').lower(): return {'Turkish': 'Turkish/kebab', 'kebab': 'Turkish/kebab', 'Indian': 'Indian/Pakistani', 'Pakistani': 'Indian/Pakistani', 'Indonesian': 'Indonesian/Malay'}.get(e, e)
    return 'Other'
u = lambda v: '' if (v or '').startswith('unverified') else v
norm = lambda s: re.sub(r'\s+|,|\(.*?\)|(지하|B)?\d+층.*$', '', s or '')
out, seen, skipped = [], set(), collections.Counter()
def add(name, name_ko, city, district, addr, phone, rating, rc, ty, cu, halal, src, verified):
    keys = {k for k in (norm(addr), norm(name_ko)) if len(k) >= 3}
    if keys & seen: skipped['duplicate'] += 1; return
    seen.update(keys)
    g, prec = geocode(addr)
    q = name_ko or name
    out.append(dict(id=len(out), n=name, ko=name_ko, c=city, d=district, a=addr, p=phone or None, lat=g and round(g[0], 6), lng=g and round(g[1], 6), gp=prec,
        r=float(rating) if re.match(r'^\d', rating or '') else None, rc=int(rc) if (rc or '').isdigit() else None, t=ty, cu=cu, h=halal, v=verified, s=src,
        k='https://map.kakao.com/link/search/' + urllib.parse.quote(q), nv='https://map.naver.com/p/search/' + urllib.parse.quote(q + ' ' + addr)))
for r in csv.DictReader(open('data/halal/places-final.csv', encoding='utf-8-sig')):
    nm = r['name']; ko = nm[nm.rfind('(') + 1:-1] if nm.endswith(')') else ''
    h = {'certified (KTO list)': 'certified', 'self-certified (KTO list)': 'self-certified'}.get(r['halal_status'], 'self-declared' if r['halal_status'] == 'self-declared' else 'unknown')
    add(nm.split(' (')[0] if ko else nm, ko, r['city'], r['district'], r['address'], r['phone'], r['rating'], r['review_count'], TYPE.get(r['type'], r['type'] if r['type'] in ('kiosk', 'market') else 'restaurant'), r['cuisine'].split(' (')[0], h, 'Diningcode + AGEE', True)
for r in csv.DictReader(open('data/halal/agee-halal-deep.csv', encoding='utf-8-sig')):
    if r['halal_status'] not in STRICT: skipped['halal not strict'] += 1; continue
    if BAD_VER.search(r['verification']): skipped['closed/branch unconfirmed'] += 1; continue
    nm = u(r['name_latin']) or r['name_korean']
    add(nm, r['name_korean'], r['city'], r['district'], r['address_ko'], u(r['phone']), u(r['rating']), u(r['review_count']), TYPE.get(r['type'], 'restaurant'), cuisine(r['cuisine']), STRICT[r['halal_status']], r['sources'][:200], r['verification'].startswith('verified'))
for r in csv.DictReader(open('data/halal/mosques.csv', encoding='utf-8-sig')):
    # AGEE/KMF list: use its own coords (no re-geocode); phone column = KMF phone only (conflicting KTO phones live in notes, never shown)
    nm = r['name']; ko = nm[nm.rfind('(') + 1:-1] if nm.endswith(')') else ''
    lat = float(r['lat']) if re.match(r'^-?\d', r['lat'] or '') else None; lng = float(r['lng']) if lat is not None else None
    cs = r['coord_source'] or ''
    q = ko or nm.split(' (')[0]
    out.append(dict(id=len(out), n=nm.split(' (')[0] if ko else nm, ko=ko, c=r['city'], d=r['district'], a=r['address_ko'] or r['address_en'], p=r['phone'] or None,
        lat=lat and round(lat, 6), lng=lng and round(lng, 6), gp=('street' if 'approximate' in cs.lower() else 'campus' if re.match(r'(university|hospital)', (r['opening_notes'] or '').lower()) else 'address') if lat else None, lc=(r.get('last_checked') or '')[:10] or None, r=None, rc=None, t='mosque',
        mt='prayer' if r['type'] == 'prayer room' else 'mosque', g=(r['opening_notes'] or '').lower().startswith('hotel'), cu='Mosque', h='n/a', v=r['verified'] == 'yes',
        s=(r['source_urls'] or '').split(';')[0][:200], k='https://map.kakao.com/link/search/' + urllib.parse.quote(q), nv='https://map.naver.com/p/search/' + urllib.parse.quote(q + ' ' + (r['address_ko'] or ''))))
def vgp(cs):
    c = (cs or '').lower()
    return 'street' if ('district' in c or 'street' in c or 'approx' in c) else 'address'
# Vegukin cross-check (AGEE, data/halal/vegukin-verified.csv): only confirmed-active self-declared rows; unconfirmed leads stay OFF.
APPROX_ADDR = ('Al-Madina Masjid', 'Al Madina Masjid Minhaj', 'Jeongwang Islamic Center')
for r in csv.DictReader(open('data/halal/vegukin-verified.csv', encoding='utf-8-sig')):
    if r['duplicate_of'] or r['status'] not in ('self-declared', 'unconfirmed'): continue
    comm = r['status'] == 'unconfirmed'   # owner 2026-10-20: add as 'Community-listed' (name/address/city/coords only)
    lat = float(r['lat']) if re.match(r'^-?\d', r['lat'] or '') else None; lng = float(r['lng']) if lat is not None else None
    nm = r['name']; q = nm
    if r['kind'] == 'food':
        if lat is None and not comm: skipped['vegukin food without coords'] += 1; continue
        keys = {k for k in (norm(r['address_ko']), norm(nm)) if len(k) >= 3}
        if keys & seen: skipped['duplicate'] += 1; continue
        seen.update(keys)
        out.append(dict(id=len(out), n=nm or r['lead_name'], ko=nm, c=r['city'], d=r['district'], a=r['address_ko'], p=None, lat=lat and round(lat, 6), lng=lng and round(lng, 6), gp=vgp(r['coord_source']) if lat else None, r=None, rc=None,
            t='kiosk' if '케밥' in nm or 'kebab' in nm.lower() else 'restaurant', cu=('Halal food' if comm else 'Turkish/kebab' if '케밥' in nm else 'Uzbek'), h='community' if comm else 'self-declared', v=True, s=r['source_url'].split(' ')[0][:200], lc=r['last_checked'] or None,
            k='https://map.kakao.com/link/search/' + urllib.parse.quote(q), nv='https://map.naver.com/p/search/' + urllib.parse.quote(q + ' ' + r['address_ko'])))
    else:
        approx = nm.startswith(APPROX_ADDR) or 'approx' in (r['coord_source'] or '').lower() or 'street' in (r['coord_source'] or '').lower()
        out.append(dict(id=len(out), n=nm, ko='', c=r['city'], d=r['district'], a=r['address_ko'], p=None, lat=lat and round(lat, 6), lng=lng and round(lng, 6),
            gp=('street' if approx or vgp(r['coord_source']) == 'street' else 'address') if lat else None, ua=nm.startswith(APPROX_ADDR), r=None, rc=None, t='mosque', mt='mosque', g=False, cu='Mosque', h='n/a', v=not comm, cm=comm,
            s=('' if comm else r['source_url'].split(' ')[0][:200]), lc=r['last_checked'] or None, k='https://map.kakao.com/link/search/' + urllib.parse.quote(q), nv='https://map.naver.com/p/search/' + urllib.parse.quote(q + ' ' + r['address_ko'])))
def img(p):
    if p['t'] == 'mosque': return None
    c = (p['cu'] or '').lower()
    if 'koryo' in c: return 'hfkoryosaram'
    if 'bakery' in c or 'bread' in c: return 'hfbakery'
    if 'kebab' in c or 'turk' in c or 'arab' in c or 'lamb' in c: return 'hfkebab'
    if 'uzbek' in c or 'central asian' in c or 'russian' in c: return 'hfuzbek'
    if 'indian' in c or 'pakistan' in c: return 'hfsouthasian'
    return 'hfdefault'
for p in out: p['img'] = img(p)
os.makedirs('public/halal-map', exist_ok=True)
json.dump({'checked': '2026-10-20', 'places': out}, open('public/halal-map/places.json', 'w'), ensure_ascii=False, separators=(',', ':'))
c = collections.Counter((p['t'], bool(p['lat'])) for p in out)
print('total', len(out), 'geocoded', sum(1 for p in out if p['lat']), 'street-level', sum(1 for p in out if p['gp'] == 'street'), dict(c), dict(skipped))
print('halal', collections.Counter(p['h'] for p in out))
# Bundle into the Worker (static strings; no D1, ~0 CPU per request)
pins = {k: open(f'announcements/miniapp/pins/{f}.svg').read().strip() for k, f in [('restaurant', 'restaurant'), ('kiosk', 'kiosk'), ('market', 'market'), ('mosque', 'mosque'), ('user', 'user-location'), ('cert', 'certified-badge')]}
html = open('public/halal-map/index.html').read().replace('__PINS__', json.dumps(pins))
data = open('public/halal-map/places.json').read()
open('src/miniapp_assets.js', 'w').write('// GENERATED by scripts/build-halal-map.py — Halal map Mini App (served at /app/halal/).\n'
    f'export const HALAL_APP_HTML = {json.dumps(html, ensure_ascii=False)};\nexport const HALAL_APP_DATA = {json.dumps(data, ensure_ascii=False)};\n')
print('bundle', len(html), len(data))
