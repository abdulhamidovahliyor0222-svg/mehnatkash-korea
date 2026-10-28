#!/usr/bin/env python3
"""Admin calls to the deployed worker (secret read from file, never printed). Usage: admin.py collect|headers|selftest|health"""
import json, sys, os, urllib.request, concurrent.futures as cf
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SECRET_FILE = os.path.join(R, "secrets/admin_secret")
if not os.path.exists(SECRET_FILE):
    sys.exit("missing secrets/admin_secret — admin endpoints use ADMIN_SECRET since 2026-10-28, not WEBHOOK_SECRET.\n"
             "Create it:  umask 077; python3 -c \"import secrets;print(secrets.token_urlsafe(32))\" > secrets/admin_secret\n"
             "Upload it:  npx wrangler secret put ADMIN_SECRET < secrets/admin_secret")
SEC = open(SECRET_FILE).read().strip()
URL = open(os.path.join(R, ".deployed_url")).read().strip()
UA = "MehnatkashKoreaDeploy/1.0 (+https://t.me/mehnatkash_korea_bot)"
def req(path, method="POST", timeout=120):
    r = urllib.request.Request(URL + path, method=method, headers={"x-admin-secret": SEC, "user-agent": UA})
    try:
        with urllib.request.urlopen(r, timeout=timeout) as f: return json.load(f)
    except urllib.error.HTTPError as e:
        try: return {"http": e.code, **json.load(e)}
        except Exception: return {"http": e.code}
    except Exception as e: return {"error": str(e)}
cmd = sys.argv[1]
if cmd == "health": print(json.dumps(req("/health", "GET"), ensure_ascii=False, indent=1))
if cmd == "selftest": print(json.dumps(req("/admin/selftest?edit=" + (sys.argv[2] if len(sys.argv) > 2 else "0")), ensure_ascii=False, indent=1))
if cmd == "headers":
    for n in (sys.argv[2:] or ["home", "jobs", "intern", "volunteer", "social", "portfolio", "profile", "signup", "studio", "deadlines", "settings", "premium"]): print(n, req(f"/admin/header?name={n}"))
if cmd == "collect":
    n = int(sys.argv[2]) if len(sys.argv) > 2 else 42
    # sequential-ish (2 at a time) to stay polite to sources
    with cf.ThreadPoolExecutor(2) as ex:
        for r in ex.map(lambda i: req(f"/admin/collect?i={i}"), range(n)): print(json.dumps(r, ensure_ascii=False))
if cmd == "task":
    for i in sys.argv[2:]: print(json.dumps(req(f"/admin/collect?i={i}"), ensure_ascii=False))
if cmd == "stats":
    from collections import defaultdict
    h = req("/health", "GET")
    by = defaultdict(int); prov = defaultdict(lambda: defaultdict(int)); kind = defaultdict(int)
    for r in h["listings"]:
        by[r["source"]] += r["n"]; prov[r["prov"] or "?"][r["source"]] += r["n"]; kind[r["kind"]] += r["n"]
    print("total", sum(by.values()), dict(by), dict(kind))
    for p, v in sorted(prov.items()): print(f"  {p}: {dict(v)}")
