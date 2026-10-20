#!/usr/bin/env python3
"""Telegram setup for Mehnatkash Korea: setWebhook (secret token), commands + descriptions per language, verify.
Reads secrets from files; never prints them. Custom User-Agent (Cloudflare blocks Python's default)."""
import json, sys, os, urllib.request, urllib.parse, subprocess
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TOKEN = open(os.path.join(R, "secrets/bot_token")).read().strip()
SECRET = open(os.path.join(R, "secrets/webhook_secret")).read().strip()
UA = "MehnatkashKoreaDeploy/1.0 (+https://t.me/mehnatkash_korea_bot)"

def call(method, **params):
    data = json.dumps(params).encode()
    req = urllib.request.Request(f"https://api.telegram.org/bot{TOKEN}/{method}", data=data, headers={"content-type": "application/json", "user-agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r: return json.load(r)
    except urllib.error.HTTPError as e:
        return json.load(e)

def strings():
    js = "import('%s/src/i18n.js').then(m=>{const o={};for(const L of ['uz','uz_cyrl','en','ru']){o[L]={};for(const k of ['cmd_start','cmd_menu','cmd_lang','cmd_help','cmd_search','bot_desc','bot_short'])o[L][k]=m.t(L,k)}console.log(JSON.stringify(o))})" % R
    return json.loads(subprocess.check_output(["node", "-e", js]))

def main():
    url = sys.argv[1].rstrip("/")
    s = strings()
    ok = lambda r: "ok" if r.get("ok") else f"FAILED {r.get('error_code')} {r.get('description')}"
    # `tg_setup.py --texts` only refreshes commands + descriptions; it never touches the webhook.
    if url != "--texts": print("setWebhook:", ok(call("setWebhook", url=f"{url}/telegram", secret_token=SECRET, drop_pending_updates=True, max_connections=40,
        allowed_updates=["message", "callback_query", "inline_query", "pre_checkout_query", "my_chat_member", "chosen_inline_result"])))
    # language_code: '' = default (Uzbek Latin), 'uz', 'en', 'ru'. Telegram has no separate code for Uzbek Cyrillic.
    for code, L in [("", "uz"), ("uz", "uz"), ("en", "en"), ("ru", "ru")]:
        cmds = [{"command": c, "description": s[L][f"cmd_{c}"]} for c in ["start", "menu", "search", "lang", "help"]]
        extra = {"language_code": code} if code else {}
        print(f"setMyCommands[{code or 'default'}]:", ok(call("setMyCommands", commands=cmds, **extra)))
        print(f"setMyDescription[{code or 'default'}]:", ok(call("setMyDescription", description=s[L]["bot_desc"][:512], **extra)))
        print(f"setMyShortDescription[{code or 'default'}]:", ok(call("setMyShortDescription", short_description=s[L]["bot_short"][:120], **extra)))
    # Group admins also get /jobs and /city in groups.
    print("setMyCommands[groups]:", ok(call("setMyCommands", commands=[{"command": "jobs", "description": "Jobs in this group's city"}, {"command": "city", "description": "Admins: set the group city"}],
        scope={"type": "all_group_chats"})))
    info = call("getWebhookInfo")["result"]
    print("webhook:", json.dumps({k: info.get(k) for k in ["url", "pending_update_count", "last_error_message", "last_error_date", "max_connections", "allowed_updates"]}, ensure_ascii=False))
    me = call("getMe")["result"]
    print("getMe:", json.dumps({k: me.get(k) for k in ["id", "username", "first_name", "can_join_groups", "supports_inline_queries"]}))

if __name__ == "__main__":
    main()
