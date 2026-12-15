# Customer app API check against a running local API, in the demo shop. All readings are SIMULATED.
import json, urllib.request, base64, os
B = os.environ.get("API", "http://localhost:8787/api")
N = [0]
def img(): N[0] += 1; return "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff\xe0cust-photo-%d" % N[0]).decode()
def call(p, body=None, method=None, tk=None):
    h = {"content-type": "application/json"}
    if tk: h["authorization"] = "Bearer " + tk
    r = urllib.request.Request(B + p, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method or ("POST" if body is not None else "GET"))
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.load(x)
    except urllib.error.HTTPError as e: return e.code, json.load(e)
FAILS = []
def ok(cond, label, extra=""):
    print(("OK   " if cond else "FAIL ") + label, extra if not cond else "")
    if not cond: FAILS.append(label)
def expect(s_r, code, label, contains=None):
    s, r = s_r; good = s == code and (contains is None or contains.lower() in json.dumps(r).lower())
    ok(good, label, f"(got {s}: {r.get('error') if isinstance(r, dict) else r})"); return r

SHOP = call("/auth/demo", {})[1]["token"]
PHONE, OTHER = "9811122233", "9811144455"
s, cu = call("/shop/customers", {"name": "Sunita Devi", "phone": PHONE, "address": "Lalpur, Ranchi"}, tk=SHOP)
D = call("/shop/deals", {"customerId": cu["id"], "mode": "exchange", "itemKind": "ring"}, tk=SHOP)[1]["id"]; A = call(f"/shop/deals/{D}", tk=SHOP)[1]["data"]["articles"][0]["id"]
expect(call(f"/shop/deals/{D}/evidence", {"articleId": A, "kind": "photo", "dataUrl": img(), "simulate": True}, tk=SHOP), 200, "shop uploads a photo")

# ---- sign in ----
expect(call("/cust/otp", {"name": "", "phone": PHONE, "address": "x"}), 400, "name required")
expect(call("/cust/otp", {"name": "Sunita", "phone": "12345", "address": "x"}), 400, "mobile checked")
r = expect(call("/cust/otp", {"name": "Sunita Devi", "phone": PHONE, "address": "Lalpur, Ranchi"}), 200, "OTP sent")
ok(r.get("demoOtp") and not r["sent"], "demo OTP shown while WhatsApp is not connected")
expect(call("/cust/verify", {"phone": PHONE, "otp": "000000" if r["demoOtp"] != "000000" else "111111"}), 400, "wrong OTP refused", "wrong OTP")
CT = expect(call("/cust/verify", {"phone": PHONE, "otp": r["demoOtp"]}), 200, "OTP verified")["token"]
expect(call("/cust/verify", {"phone": PHONE, "otp": r["demoOtp"]}), 400, "OTP cannot be used twice")
r2 = call("/cust/otp", {"name": "Other", "phone": OTHER, "address": "Ranchi"})[1]
OT = call("/cust/verify", {"phone": OTHER, "otp": r2["demoOtp"]})[1]["token"]

# ---- sessions are separate ----
expect(call("/shop/customers", tk=CT), 401, "customer sign-in cannot open the shop app")
expect(call("/me/records", tk=SHOP), 401, "shop sign-in cannot open the customer app")
expect(call("/me/records"), 401, "customer app needs sign-in")

# ---- records by verified mobile ----
me = expect(call("/me", tk=CT), 200, "profile"); ok(me["phone"].endswith("2233") and me["phone"].startswith("xx"), "mobile shown masked")
lst = expect(call("/me/records", tk=CT), 200, "records list")
mine = [x for x in lst if x["id"] == D]; ok(len(mine) == 1 and mine[0]["isNew"] and mine[0]["open"], "deal from the shop listed, marked new")
ok(all(x["id"] != D for x in call("/me/records", tk=OT)[1]), "other customer does not see it")
expect(call(f"/me/records/{D}", tk=OT), 404, "other customer cannot open it")
rec = expect(call(f"/me/records/{D}", tk=CT), 200, "record opens")
ok(rec["seenAt"] is None and len(rec["files"]) == 1 and rec["role"] == "owner", "files shown, never seen before")
expect(call(f"/me/records/{D}/seen", {}, tk=CT), 200, "marked as seen")
ok(not [x for x in call("/me/records", tk=CT)[1] if x["id"] == D][0]["isNew"], "not new after seen")

# ---- jeweller changes something: customer sees it as new ----
import time; time.sleep(1.1)
expect(call(f"/shop/deals/{D}/evidence", {"articleId": A, "kind": "photo", "dataUrl": img(), "simulate": True}, tk=SHOP), 200, "shop uploads another photo")
ok([x for x in call("/me/records", tk=CT)[1] if x["id"] == D][0]["isNew"], "record marked new after the shop's upload")
rec = call(f"/me/records/{D}", tk=CT)[1]; ok(len(rec["files"]) == 2 and rec["seenAt"], "new photo visible with the last-seen time")

# ---- read-only: no way to change ----
expect(call(f"/me/records/{D}/evidence", {"kind": "photo", "dataUrl": img()}, tk=CT), 404, "customer cannot upload")
expect(call(f"/shop/deals/{D}/evidence", {"articleId": A, "kind": "photo", "dataUrl": img()}, tk=CT), 401, "customer token refused on shop routes")

# ---- something looks wrong ----
fid = rec["files"][0]["id"]
expect(call(f"/me/records/{D}/concern", {"message": "no"}, tk=CT), 400, "empty message refused")
expect(call(f"/me/records/{D}/concern", {"message": "This photo is not my ring", "fileId": "00000000-0000-0000-0000-000000000000"}, tk=CT), 400, "file from elsewhere refused")
expect(call(f"/me/records/{D}/concern", {"message": "This photo is not my ring", "fileId": fid}, tk=OT), 404, "other customer cannot complain on it")
expect(call(f"/me/records/{D}/concern", {"message": "This photo is not my ring", "fileId": fid}, tk=CT), 201, "concern sent")
dv = call(f"/shop/deals/{D}", tk=SHOP)[1]
ok(len(dv["concerns"]) == 1 and dv["concerns"][0]["by"] == "Sunita Devi" and not dv["concerns"][0]["reply"], "shop sees it on the deal")
ok(any(e["kind"] == "concern" and e["actor"] == "customer" for e in dv["events"]), "concern in the timeline")
ks = expect(call("/shop/concerns", tk=SHOP), 200, "shop's list of messages"); K = [k for k in ks if k["dealId"] == D][0]
expect(call(f"/shop/concerns/{K['id']}/reply", {"reply": "Sorry, we will ask you to allow the change by OTP"}, tk=SHOP), 200, "shop replies")
rec = call(f"/me/records/{D}", tk=CT)[1]; ok(rec["concerns"][0]["reply"].startswith("Sorry"), "customer sees the reply")
ok(len(call(f"/shop/deals/{D}", tk=SHOP)[1]["files"]) == 2, "the record itself did not change")

# ---- shop QR at the counter ----
code = call("/shop/settings", tk=SHOP)[1]["qrCode"]; ok(code and len(code) == 12, "shop has a QR code")
sp = expect(call(f"/me/shop/{code}", tk=CT), 200, "shop QR opens")
ok(sp["current"] and sp["current"]["id"] == D and sp["shop"]["isDemo"], "deal going on now shown first")
op = call(f"/me/shop/{code}", tk=OT)[1]; ok(op["current"] is None and not op["records"], "other customer sees nothing at this shop")
expect(call("/me/shop/NOTASHOPCODE", tk=CT), 404, "unknown QR refused")

# ---- assistant ----
s, r = call("/me/assistant", {"messages": [{"role": "user", "text": "What is HUID?"}]}, tk=CT)
ok(s == 200 and r.get("answer") or s == 503, "assistant answers (or says it is not set up here)", (s, r))
expect(call("/me/assistant", {"messages": []}, tk=CT), 400, "empty question refused")

print("\nALL PASSED" if not FAILS else f"\n{len(FAILS)} FAILED: {FAILS}")
