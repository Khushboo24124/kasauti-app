# End-to-end API check against a running local API (npm run dev:api) in the demo shop. All readings are SIMULATED.
import json, urllib.request, base64, os, sys
B = os.environ.get("API", "http://localhost:8787/api"); TK = None
N = [0]
def img():  # a different fake photo every time (the same photo cannot be uploaded twice)
    N[0] += 1; return "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff\xe0demo-photo-%d" % N[0]).decode()
def clip(mime): N[0] += 1; return f"data:{mime};base64," + base64.b64encode(b"\x1aE\xdf\xa3demo-%d" % N[0]).decode()
def call(p, body=None, method=None, auth=True):
    h = {"content-type": "application/json"}
    if auth and TK: h["authorization"] = "Bearer " + TK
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

s, r = call("/auth/demo", {}, auth=False); TK = r["token"]

# ---- rates per karat ----
K = {"9990": ("12200", "13000"), "9160": ("11100", "12000"), "8330": ("10100", "10900"), "7500": ("9100", "9800"), "5850": ("7100", "7650")}
r = expect(call("/shop/settings/rates", {"karats": {k: {"buy": b, "sell": s} for k, (b, s) in K.items()}}, "PUT"), 200, "karat rates saved")
expect(call("/shop/settings/rates", {"karats": {**{k: {"buy": b, "sell": s} for k, (b, s) in K.items()}, "8330": {"buy": "13500", "sell": "13600"}}}, "PUT"), 400, "20K dearer than 22K refused")

# ---- customer: ID is required for every deal ----
s, cu = call("/shop/customers", {"name": "Kamla Devi", "phone": "9876543210", "address": "Main Road, Ranchi"}); C = cu["id"]
d0 = expect(call("/shop/deals", {"customerId": C, "mode": "exchange", "itemKind": "bangle"}), 201, "deal without ID allowed (optional in prototype)")
ok(not any("18 or older" in t for t, _ in call(f"/shop/deals/{d0['id']}")[1]["checklist"]["otp1"]), "no age check without ID")
p = expect(call(f"/shop/customers/{C}/id-document", {"dataUrl": img(), "simulate": True}), 200, "ID read")
idf = [f for f in p["files"] if f["kind"] == "id_doc"][0]["id"]
p = expect(call(f"/shop/customers/{C}/files/{idf}/remove", {}), 200, "wrong ID photo removed"); ok(p["idDoc"] is None, "ID details cleared after removal")
expect(call(f"/shop/customers/{C}/id-document", {"dataUrl": img(), "simulate": True}), 200, "ID read again")

# ---- the A4 mat ----
s, mat = call("/shop/scales", {}); Q = mat["qrs"]
PX, OFF = 4, (30, 50)
CEN = {1: (25, 25), 2: (185, 25), 3: (185, 272), 4: (25, 272)}
def P(x, y): return {"x": OFF[0] + x * PX, "y": OFF[1] + y * PX}
def qrs(corners=(1, 2, 3, 4), side=22):
    return [{"text": Q[str(c)], "corners": [P(CEN[c][0] + dx, CEN[c][1] + dy) for dx, dy in ((-side/2, -side/2), (side/2, -side/2), (side/2, side/2), (-side/2, side/2))]} for c in corners]
LW = {"length": [P(60, 100), P(120, 100)], "width": [P(80, 90), P(80, 115)]}

# ---- exchange: 2 pieces, family co-pilot, bill optional ----
s, d = call("/shop/deals", {"customerId": C, "mode": "exchange", "itemKind": "bangle", "otpChannel": "whatsapp", "copilot": {"name": "Ravi", "phone": "9123456789", "relation": "son"}}); D = d["id"]
d = expect(call(f"/shop/deals/{D}/articles", {"kind": "ring"}), 200, "second piece added"); A1, A2 = [a["id"] for a in d["data"]["articles"]]
d = expect(call(f"/shop/deals/{D}/articles", {"kind": "chain"}), 200, "third piece added")
A3 = d["data"]["articles"][2]["id"]
d = expect(call(f"/shop/deals/{D}/articles/{A3}/remove", {}), 200, "third piece removed"); ok(len(d["data"]["articles"]) == 2, "two pieces left")
ev = lambda a, kind, **kw: call(f"/shop/deals/{D}/evidence", {"articleId": a, "kind": kind, "dataUrl": kw.pop("url", None) or img(), "simulate": kw.pop("sim", True), **kw})
same = img()
expect(ev(A1, "photo", url=same), 200, "photo 1")
expect(ev(A1, "photo", url=same), 409, "same photo twice refused", "already uploaded")
d = expect(ev(A1, "photo"), 200, "photo 2")
wrong = [f for f in d["files"] if f["kind"] == "photo"][-1]["id"]
d = expect(call(f"/shop/deals/{D}/files/{wrong}/remove", {"reason": "wrong piece"}), 200, "wrong photo removed")
ok(d["data"]["articles"][0]["counts"]["photos"] == 1, "photo count drops after removal")
ev(A1, "photo"); ev(A2, "photo"); ev(A2, "photo")
ev(A2, "bis")
sc = lambda a, mode, q=None, pts=None: call(f"/shop/deals/{D}/evidence", {"articleId": a, "kind": "scale", "measure": mode, "dataUrl": img(), "qrs": q if q is not None else qrs(), "points": pts or LW})
expect(sc(A1, "lw"), 422, "unconfirmed mat refused", "10 cm")
expect(call(f"/shop/scales/{mat['id']}/confirm-print", {"tenCm": True}), 200, "mat print confirmed")
bad = qrs(); bad[0]["text"] = bad[0]["text"][:-1] + ("A" if bad[0]["text"][-1] != "A" else "B")
expect(sc(A1, "lw", q=bad), 422, "altered QR refused", "altered")
# weight and mat come before the consent to test now
for a in (A1, A2): expect(ev(a, "weight"), 200, "weight before consent"); expect(sc(a, "lw"), 200, "mat before consent")
expect(sc(A1, "lw", q=[{"text": "KSC1.ABCDEFGHJK.abcdefghijklmnop", "corners": []}]), 422, "old single-QR scale refused", "old")
expect(sc(A1, "lw", q=qrs((1, 2, 3))), 422, "missing corner refused", "4 corner")
expect(sc(A1, "lw", q=qrs(side=70)), 422, "wrongly printed mat refused", "true size")
d = expect(sc(A1, "lw", pts={"length": [P(60, 100), P(130, 100)], "width": [P(80, 90), P(80, 115)]}), 200, "measured again")
ok(d["data"]["articles"][0]["size"]["mm"]["length"] == 70 and len([f for f in d["files"] if f["kind"] == "scale" and f["meta"]["articleId"] == A1]) == 1, "measure again replaces the old photo")
expect(sc(A1, "height", pts={"height": [P(60, 100), P(60, 104)]}), 200, "height (optional) measured")
expect(ev(A1, "report", method="lab"), 409, "test before consent refused", "agrees to testing")
# Next locks a step; changing it needs the customer's OTP
expect(call(f"/shop/deals/{D}/lock", {"step": "weight"}), 200, "weight step locked (Next)")
expect(ev(A1, "weight"), 409, "locked step refused", "locked")
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "unlock", "step": "weight"}); ok(s == 200, "unlock OTP sent")
expect(call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]}), 200, "customer allowed the change")
expect(ev(A1, "weight"), 200, "weight changed after unlock")
for st in ("pieces", "bill", "weight", "photos", "mat"): call(f"/shop/deals/{D}/lock", {"step": st})
d = call(f"/shop/deals/{D}")[1]; ok(d["checklist"]["otp1Ready"], "consent-to-test checklist ready")
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "otp1"}); ok(bool(o.get("copilotLink")), "co-pilot message 1 link")
expect(call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]}), 200, "consent to test given")
expect(call(f"/shop/deals/{D}/articles", {"kind": "coin"}), 409, "no new pieces after consent")
# piece 1: shop check first, then a RAWA lab report (needs the melt consent); jeweller chooses which result to use
expect(call(f"/shop/deals/{D}/self-test", {"articleId": A1, "technique": "touchstone"}), 400, "shop check needs the voice verdict", "voice verdict")
d = expect(ev(A1, "voice", url=clip("audio/wav")), 200, "voice verdict heard (SIMULATED)")
v = d["data"]["articles"][0]["voiceVerdict"]; ok(v["purityBp"] == "9160" and "22 carat" in v["transcript"] and v["source"] == "SIMULATED", "purity taken from the voice, not typed", v)
d = expect(call(f"/shop/deals/{D}/self-test", {"articleId": A1, "purityBp": "9990", "technique": "touchstone"}), 200, "shop check recorded from the voice verdict")
t1 = d["data"]["articles"][0]["test"]; ok(t1["purityBp"] == "9160" and t1["voiceFileId"] and t1["method"] == "simulated" and t1["measuredBy"] == "self", "typed purity ignored; the voice decides; simulated voice stays SIMULATED", t1)
expect(ev(A1, "report", method="lab", simulatedSample="RAWA"), 409, "melted-sample report refused without melt consent", "consent to melt")
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "melt", "articleIds": [A1]}); ok(s == 200, "melt OTP sent")
expect(call(f"/deals/{D}/copilot", {"k": d["copilotKey"], "action": "approve"}, auth=False), 200, "co-pilot approves melt")
d = expect(ev(A1, "report", method="lab", simulatedSample="RAWA"), 200, "lab report read")
a1 = d["data"]["articles"][0]; ok(len(a1["tests"]) == 2 and a1["test"]["method"] == "simulated", "two tests kept, newest used")
t = a1["test"]; ok(t["melted"] and all(c["ok"] for c in t["checks"]), "report checks pass", t["checks"])
selfid = [x for x in a1["tests"] if x["measuredBy"] == "self"][0]["id"]
d = expect(call(f"/shop/deals/{D}/choose-test", {"articleId": A1, "testId": selfid}), 200, "jeweller chooses the shop check")
ok(d["data"]["articles"][0]["test"]["id"] == selfid, "chosen test used")
labid = [x for x in d["data"]["articles"][0]["tests"] if x["measuredBy"] != "self"][0]["id"]
call(f"/shop/deals/{D}/choose-test", {"articleId": A1, "testId": labid})
# piece 2: self test; removing its voice note reopens it
# piece 2 is hallmarked: the hallmark record can be the purity source
d = expect(call(f"/shop/deals/{D}/hallmark-test", {"articleId": A2}), 200, "hallmark record used as a purity source")
h = d["data"]["articles"][1]["test"]; ok(h["measuredBy"] == "hallmark" and h["purityBp"] == "7500" and h["method"] == "simulated" and h["huid"] == "3718G7", "hallmark purity from BIS CARE (SIMULATED reading stays labelled)", h)
ok(any(not c["ok"] and "differs" in c["text"] for c in h["checks"]), "weight checked against the hallmark record", h["checks"])
expect(call(f"/shop/deals/{D}/hallmark-test", {"articleId": A2}), 409, "hallmark record not added twice", "already")
d = expect(ev(A2, "voice", url=clip("audio/wav")), 200, "voice verdict")
expect(call(f"/shop/deals/{D}/self-test", {"articleId": A2, "technique": "melt"}), 409, "self test by melting needs melt consent")
d = expect(call(f"/shop/deals/{D}/self-test", {"articleId": A2, "technique": "touchstone"}), 200, "self test recorded")
voice = [f for f in d["files"] if f["kind"] == "voice" and f["meta"]["articleId"] == A2][0]["id"]
d = call(f"/shop/deals/{D}/files/{voice}/remove", {})[1]
ok(not any(t.get("voiceFileId") == voice for t in d["data"]["articles"][1]["tests"]) and "voiceVerdict" not in d["data"]["articles"][1], "removing the voice note removes its verdict and that test")
ev(A2, "voice", url=clip("audio/wav")); expect(call(f"/shop/deals/{D}/self-test", {"articleId": A2, "technique": "touchstone"}), 200, "self test recorded again from the new voice note")
expect(call(f"/shop/deals/{D}/otp", {"purpose": "otp2"}), 409, "final OTP refused before the result is accepted", "checklist")
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "result"}); ok(s == 200, "result OTP sent")
expect(call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]}), 200, "customer accepted the result")
expect(call(f"/shop/deals/{D}/self-test", {"articleId": A2, "purityBp": "8330"}), 409, "test locked after acceptance", "locked")
call(f"/shop/deals/{D}/new-item", {"name": "Necklace", "netG": "12.000", "purityBp": "9160", "makingPct": "15"})
call(f"/shop/deals/{D}/payment", {"mode": "adjusted"})
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "otp2"}); res = o["result"]
ok(len(res["articles"]) == 2 and res["newItem"]["rate"] == "12000.00", "result per piece, new item at the 22K selling rate", res.get("newItem"))
print("    ", [(a["label"], a["purity"], a["rate"], a["payout"]) for a in res["articles"]], res["balance"])
expect(call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]}), 200, "final consent")
rp = expect(call(f"/deals/{D}?k={d['viewKey']}", auth=False), 200, "public report"); ok(rp["verified"] is True, "signature verified")
d = call(f"/shop/deals/{D}")[1]
expect(call(f"/shop/deals/{D}/files/{d['files'][0]['id']}/remove", {}), 409, "no removal after final consent", "signed")
expect(call(f"/shop/deals/{D}/otp", {"purpose": "unlock", "step": "weight"}), 409, "no unlock after final consent", "signed")
expect(ev(A1, "melt"), 200, "melting photo after the sale")

# ---- gold loan with 2 pieces ----
s, d = call("/shop/deals", {"customerId": C, "mode": "pledge", "itemKind": "chain", "loanMonths": "6"}); D = d["id"]
d = call(f"/shop/deals/{D}/articles", {"kind": "earrings"})[1]; L1, L2 = [a["id"] for a in d["data"]["articles"]]
for a in (L1, L2): ev(a, "photo"); ev(a, "photo"); ev(a, "video", url=clip("video/webm")); ev(a, "bill"); ev(a, "weight"); sc(a, "lw")
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "otp1"}); call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]})
expect(call(f"/shop/deals/{D}/otp", {"purpose": "melt", "articleIds": [L1]}), 409, "no melting for a loan", "never melted")
for a in (L1, L2):
    ev(a, "report", method="machine"); ev(a, "machine_video", url=clip("video/webm"))
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "result"}); call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]})
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "otp2"}); expect(call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]}), 200, "loan approved")
loan = [l for l in call("/shop/loans")[1] if l["dealId"] == D][0]
call(f"/shop/loans/{loan['id']}/payments", {"amount": loan["owed"]["total"], "mode": "upi"})
ev(L1, "release_weight"); ev(L1, "release_photo")
expect(call(f"/shop/deals/{D}/otp", {"purpose": "release"}), 409, "release needs every piece weighed", "weigh")
ev(L2, "release_weight")
s, o = call(f"/shop/deals/{D}/otp", {"purpose": "release"}); d = expect(call(f"/shop/deals/{D}/verify", {"otp": o["demoOtp"]}), 200, "released")
s, its = call("/shop/stock/items"); ok(len([i for i in its if i["bucket"] == "returned"]) == 2 and len([i for i in its if i["bucket"] == "old_unmelted"]) == 2, "stock: 2 old pieces, 2 returned")
print("\n" + ("ALL PASSED" if not FAILS else f"{len(FAILS)} FAILED: {FAILS}"))
sys.exit(1 if FAILS else 0)
