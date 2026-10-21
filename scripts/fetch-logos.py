# Fetch official site icons for universities (data/students/universities.csv) and job brands -> assets/logos/*.png (96px)
import csv, io, json, re, sys, urllib.request, urllib.parse, ssl
from PIL import Image
ctx = ssl.create_default_context(); ctx.check_hostname = False; ctx.verify_mode = ssl.CERT_NONE
UA = {"User-Agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1"}
def get(u, t=6):
    r = urllib.request.urlopen(urllib.request.Request(u, headers=UA), timeout=t, context=ctx); return r.read(), r.geturl()
def root(h):
    p = h.split("."); return ".".join(p[-3:]) if p[-1] == "kr" and p[-2] in ("ac", "co", "or", "go") else ".".join(p[-2:])
def icons(home):
    try: html, final = get(home)
    except Exception as e: return [], home
    html = html.decode("utf8", "ignore"); out = []
    for m in re.finditer(r"<link[^>]+>", html, re.I):
        t = m.group(0); rel = (re.search(r'rel=["\']?([^"\'>]+)', t, re.I) or [None, ""])[1].lower(); href = re.search(r'href=["\']?([^"\'\s>]+)', t, re.I)
        if href and "icon" in rel:
            sz = re.search(r'sizes=["\']?(\d+)', t); pr = (300 if "apple" in rel else 0) + int(sz.group(1) if sz else 16)
            out.append((pr, urllib.parse.urljoin(final, href.group(1))))
    out.sort(reverse=True); u = urllib.parse.urlparse(final)
    base = f"{u.scheme}://{u.netloc}"
    return [x[1] for x in out] + [base + "/apple-touch-icon.png", base + "/favicon.ico"], final
def save(src, path):
    b, _ = get(src); im = Image.open(io.BytesIO(b))
    if getattr(im, "n_frames", 1) > 1 or im.format == "ICO":
        try: im.size = max(im.info.get("sizes", [im.size])); 
        except Exception: pass
    im = im.convert("RGBA")
    if min(im.size) < int(__import__("os").environ.get("MINSZ", "32")): raise ValueError("too small %s" % (im.size,))
    S = int(__import__("os").environ.get("OUTSZ", "96")); im.thumbnail((S, S), Image.LANCZOS); c = Image.new("RGBA", (S, S), (255, 255, 255, 255))
    c.paste(im, ((S - im.width) // 2, (S - im.height) // 2), im); c.convert("RGB").save(path, "PNG", optimize=True); return im.size
def fetch(name, homes, path):
    for home in homes:
        cands, final = icons(home)
        for s in cands:
            try: sz = save(s, path); return s, final
            except Exception: pass
    for home in homes:  # fallback: site's own favicon via Google s2
        d = urllib.parse.urlparse(home).netloc; s = f"https://www.google.com/s2/favicons?domain={d}&sz=128"
        try: save(s, path); return s, home
        except Exception: pass
    return None, None
if __name__ == "__main__":
    res = {}
    job = json.load(open(sys.argv[1]))
    from concurrent.futures import ThreadPoolExecutor
    def one(j):
        key, homes, path = j; s, f = fetch(key, homes, path); print(("OK  " if s else "MISS"), key, s, flush=True); return key, {"src": s, "site": f, "file": path if s else None}
    with ThreadPoolExecutor(24) as ex: res = dict(ex.map(one, job))
    json.dump(res, open(sys.argv[2], "w"), ensure_ascii=False, indent=1)
