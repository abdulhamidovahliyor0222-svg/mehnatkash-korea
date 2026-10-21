# Wikimedia Commons logo fetch: search File: namespace, take 192px thumb, record license.
import json, sys, urllib.request, urllib.parse, io
from concurrent.futures import ThreadPoolExecutor
sys.path.insert(0, "scripts"); import importlib.util as u
sp = u.spec_from_file_location("f", "scripts/fetch-logos.py"); F = u.module_from_spec(sp); sp.loader.exec_module(F)
UA = {"User-Agent": "MehnatkashKoreaBot/1.0 (logo fetch; contact via t.me/mehnatkash_korea_bot)"}
def api(**q):
    q.update(format="json"); r = urllib.request.urlopen(urllib.request.Request("https://commons.wikimedia.org/w/api.php?" + urllib.parse.urlencode(q), headers=UA), timeout=20); return json.load(r)
def cands(query, n=6):
    d = api(action="query", list="search", srsearch=query + " filetype:bitmap|drawing", srnamespace=6, srlimit=n)
    return [x["title"] for x in d["query"]["search"]]
def info(title):
    d = api(action="query", titles=title, prop="imageinfo", iiprop="url|extmetadata", iiurlwidth=192)
    p = next(iter(d["query"]["pages"].values()))["imageinfo"][0]; m = p.get("extmetadata", {})
    return p.get("thumburl") or p["url"], p["descriptionurl"], m.get("LicenseShortName", {}).get("value", "?")
if __name__ == "__main__":
    job = json.load(open(sys.argv[1])); res = {}
    def one(j):
        key, query, path, pick = j
        try:
            ts = cands(query); t = ts[pick] if pick < len(ts) else None
            if not t: return key, None, ts
            th, desc, lic = info(t)
            req = urllib.request.Request(th, headers=UA); b = urllib.request.urlopen(req, timeout=20).read()
            open("/tmp/cm.bin", "wb")  # noqa
            from PIL import Image
            im = Image.open(io.BytesIO(b)).convert("RGBA"); im.thumbnail((84, 84), Image.LANCZOS)
            c = Image.new("RGBA", (96, 96), (255, 255, 255, 255)); c.paste(im, ((96 - im.width)//2, (96 - im.height)//2), im); c.convert("RGB").save(path)
            return key, {"title": t, "page": desc, "license": lic, "file": path}, ts
        except Exception as e: return key, None, str(e)
    with ThreadPoolExecutor(6) as ex:
        for k, v, ts in ex.map(one, job): res[k] = v; print(k, "|", v and v["title"], "|", v and v["license"], "| alts:", ts if not v else "")
    json.dump(res, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
