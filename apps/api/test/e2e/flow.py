# End-to-end API check against a running local API (npm run dev:api) in the demo shop. All readings are SIMULATED.
import json, urllib.request, base64, datetime
B="http://localhost:8787/api"; TK=None
IMG="data:image/jpeg;base64,"+base64.b64encode(b"\xff\xd8\xff\xe0demo-photo").decode()
VID="data:video/webm;base64,"+base64.b64encode(b"\x1aE\xdf\xa3demo").decode()
AUD="data:audio/webm;base64,"+base64.b64encode(b"\x1aE\xdf\xa3voice").decode()
def call(p, body=None, method=None, auth=True):
    h={"content-type":"application/json"}
    if auth and TK: h["authorization"]="Bearer "+TK
    r=urllib.request.Request(B+p, data=json.dumps(body).encode() if body is not None else None, headers=h, method=method or ("POST" if body is not None else "GET"))
    try:
        with urllib.request.urlopen(r) as x: return x.status, json.load(x)
    except urllib.error.HTTPError as e: return e.code, json.load(e)
ok=lambda s,r,label: print(("OK  " if s<300 else "ERR ")+label, "" if s<300 else r)
s,r=call("/auth/demo",{},auth=False); TK=r["token"]
call("/shop/settings/rates",{"sell24":"13000","buy24":"12200"},"PUT")
# customers
print("bad phone:", call("/shop/customers",{"name":"A","phone":"123","address":"x"})[1])
s,c1=call("/shop/customers",{"name":"Kamla Devi","phone":"9876543210","address":"Main Road, Ranchi"}); ok(s,c1,"customer created"); C=c1["id"]
print("dup phone:", call("/shop/customers",{"name":"B","phone":"9876543210","address":"x"})[1])
s,p=call(f"/shop/customers/{C}/id-document",{"dataUrl":IMG,"simulate":True}); ok(s,p,"ID read"); print("   ", p["idDoc"])
s,r=call("/shop/customers?q=kam"); print("search:", [x["name"] for x in r])
ev=lambda d,kind,**kw: call(f"/shop/deals/{d}/evidence",{"kind":kind,"dataUrl":kw.pop("url",IMG),"simulate":kw.pop("sim",True),**kw})
s,sc=call("/shop/scales",{}); Q=sc["qr"]
corners={"tl":{"x":100,"y":100},"tr":{"x":460,"y":100},"br":{"x":460,"y":460},"bl":{"x":100,"y":460}}
top={"length":[{"x":600,"y":200},{"x":864,"y":200}],"width":[{"x":600,"y":300},{"x":600,"y":420}]}
side={"height":[{"x":600,"y":200},{"x":600,"y":236}]}
def record(d, video=False, bis=False):
    for k in ["photo","photo"]: ev(d,k)
    if video: ok(*ev(d,"video",url=VID)[:2],"video")
    ok(*call(f"/shop/deals/{d}/evidence",{"kind":"scale","dataUrl":IMG,"qr":Q,"corners":corners,"points":top,"measure":"top"})[:2],"scale top")
    s,r=call(f"/shop/deals/{d}/evidence",{"kind":"scale","dataUrl":IMG,"qr":Q,"corners":corners,"points":side,"measure":"side"}); ok(s,r,"scale side"); print("    size:", r["data"]["size"]["mm"])
    ok(*ev(d,"weight")[:2],"weight")
    if bis: s,r=ev(d,"bis"); print("    bis checks:", [x["text"] for x in r["data"]["huid"]["checks"]])
# ---- SELL (docs mandatory) ----
s,d=call("/shop/deals",{"customerId":C,"mode":"sell","itemKind":"bangle","otpChannel":"whatsapp"}); D1=d["id"]
record(D1)
print("otp1 without bill:", call(f"/shop/deals/{D1}/otp",{"purpose":"otp1"})[1])
s,r=ev(D1,"bill"); print("    bill:", r["data"]["bill"]["shop"], r["data"]["bill"]["karat"], "estimate", r["data"].get("estimate"))
ok(*ev(D1,"weight")[:2],"re-weigh → estimate"); s,r=call(f"/shop/deals/{D1}"); print("    estimate:", r["data"]["estimate"])
print("report before otp1:", ev(D1,"report")[1])
s,o=call(f"/shop/deals/{D1}/otp",{"purpose":"otp1"}); ok(s,o,"otp1"); print("    sent:",o["sent"],o["how"],"demo:",o.get("demoOtp") is not None,"copilot link:",bool(o.get("copilotLink")))
print("wrong otp:", call(f"/shop/deals/{D1}/verify",{"otp":"000000"})[1])
ok(*call(f"/shop/deals/{D1}/verify",{"otp":o["demoOtp"]})[:2],"verify otp1")
# self test path
print("self-test no photos:", call(f"/shop/deals/{D1}/self-test",{"purityBp":"9160"})[1])
ev(D1,"test_photo"); ev(D1,"test_photo"); ev(D1,"voice",url=AUD,sim=False)
s,r=call(f"/shop/deals/{D1}/self-test",{"purityBp":"8330","technique":"touchstone"}); ok(s,r,"self test"); print("    test:", r["data"]["test"]["method"], r["data"]["test"]["note"])
ok(*call(f"/shop/deals/{D1}/payment",{"mode":"cash"})[:2],"payment")
s,o=call(f"/shop/deals/{D1}/otp",{"purpose":"otp2"}); ok(s,o,"otp2")
res=o["result"]; [print("    ",l["label"],l["amount"]) for l in res["old"]["lines"]]; print("    →",res["balance"])
ok(*call(f"/shop/deals/{D1}/verify",{"otp":o["demoOtp"]})[:2],"verify otp2")
ok(*ev(D1,"melt")[:2],"melt photo"); s,r=call(f"/shop/deals/{D1}/close",{}); print("closed:", r["status"])
# ---- EXCHANGE with co-pilot, docs optional, lab sent out ----
s,c2=call("/shop/customers",{"name":"Sunita","phone":"9876500011","address":"Lalpur"}); C2=c2["id"]
s,d=call("/shop/deals",{"customerId":C2,"mode":"exchange","itemKind":"ring","otpChannel":"sms","copilot":{"name":"Ravi","phone":"9123456789","relation":"son"}}); D2=d["id"]
record(D2, bis=True)
s,o=call(f"/shop/deals/{D2}/otp",{"purpose":"otp1"}); ok(s,o,"exchange otp1 without ID/bill (optional)"); print("    channel:",o["channel"],o["how"],"copilot msg:",bool(o.get("copilotLink")))
s,full=call(f"/shop/deals/{D2}"); CK=full["copilotKey"]; VK=full["viewKey"]
print("co-pilot pause:", call(f"/deals/{D2}/copilot",{"k":CK,"action":"pause","note":"wait for me"},auth=False)[0])
print("verify while paused:", call(f"/shop/deals/{D2}/verify",{"otp":o["demoOtp"]})[1])
print("customer link can't act as co-pilot:", call(f"/deals/{D2}/copilot",{"k":VK,"action":"resume"},auth=False)[1])
call(f"/deals/{D2}/copilot",{"k":CK,"action":"resume"},auth=False)
print("co-pilot approves otp1:", call(f"/deals/{D2}/copilot",{"k":CK,"action":"approve"},auth=False))
call(f"/shop/deals/{D2}/sent-out",{"sentOut":True,"sentBy":"customer"})
ev(D2,"report",method="lab"); s,r=ev(D2,"after"); print("    after-test check:", r["data"]["afterCheck"])
print("new item:", call(f"/shop/deals/{D2}/new-item",{"name":"Necklace","netG":"12.000","purityBp":"9160","makingPct":"15"})[0])
call(f"/shop/deals/{D2}/payment",{"mode":"upi"})
s,o=call(f"/shop/deals/{D2}/otp",{"purpose":"otp2"}); r=o["result"]; print("    exchange:", r["newItem"]["total"], r["old"]["payout"], r["balance"])
print("co-pilot approves final:", call(f"/deals/{D2}/copilot",{"k":CK,"action":"approve"},auth=False))
s,pubr=call(f"/deals/{D2}?k={VK}",auth=False); print("public report:", pubr["status"], "signed+verified:", pubr["signed"], pubr["verified"], "role", pubr["role"], "files", len(pubr["files"]), pubr["customer"])
s,fr=call(f"/deals/{D2}?k=WRONGKEY",auth=False); print("wrong key:", s)
# file link
u=pubr["files"][0]["url"]; x=urllib.request.urlopen("http://localhost:8787"+u); print("file link:", x.status, x.headers["content-type"])
# ---- MINOR ----
s,c3=call("/shop/customers",{"name":"Teen","phone":"9876500022","address":"x"}); C3=c3["id"]
# simulated ID always adult; set dob via direct SQL later
# ---- LOAN ----
s,d=call("/shop/deals",{"customerId":C,"mode":"pledge","itemKind":"chain","otpChannel":"whatsapp","loanMonths":"6"}); D3=d["id"]
record(D3); ev(D3,"bill")
print("loan otp1 without video:", call(f"/shop/deals/{D3}/otp",{"purpose":"otp1"})[1])
ev(D3,"video",url=VID)
s,o=call(f"/shop/deals/{D3}/otp",{"purpose":"otp1"}); call(f"/shop/deals/{D3}/verify",{"otp":o["demoOtp"]})
ev(D3,"report",method="machine"); ev(D3,"machine_video",url=VID)
ok(*call(f"/shop/deals/{D3}/loan-amount",{"amount":"50000"})[:2],"customer takes less")
s,o=call(f"/shop/deals/{D3}/otp",{"purpose":"otp2"}); print("    loan:", o["result"]["loan"])
call(f"/shop/deals/{D3}/verify",{"otp":o["demoOtp"]})
s,L=call("/shop/loans"); L=[l for l in L if l["dealId"]==D3][0]; print("    loan owed:", L["owed"], "overdue", L["overdue"])
print("release before paying:", (ev(D3,"release_weight"), ev(D3,"release_photo"), call(f"/shop/deals/{D3}/otp",{"purpose":"release"}))[2][1])
print("overpay:", call(f"/shop/loans/{L['id']}/payments",{"amount":"999999","mode":"cash"})[1])
print("default before due:", call(f"/shop/loans/{L['id']}/default",{"notice":"letter sent on 1 Jan by post"})[1])
s,L2=call(f"/shop/loans/{L['id']}/payments",{"amount":L["owed"]["total"],"mode":"upi"}); print("    paid; owed now:", L2["owed"])
s,o=call(f"/shop/deals/{D3}/otp",{"purpose":"release"}); ok(s,o,"release otp"); s,r=call(f"/shop/deals/{D3}/verify",{"otp":o["demoOtp"]}); print("    status:", r["status"])
# ---- STOP ----
s,d=call("/shop/deals",{"customerId":C,"mode":"sell","itemKind":"ring"}); D4=d["id"]; s,r=call(f"/shop/deals/{D4}/stop",{"reason":"customer refused the test"}); print("stopped:", r["status"], r["events"][-1]["note"])
# ---- STOCK ----
s,it=call("/shop/stock/items",{"description":"22K necklace","kind":"necklace","purityBp":"9160","netG":"12.000","grossG":"12.100","source":"opening"}); ok(s,it,"stock item"); I1=it["id"]
s,r=call(f"/shop/stock/items/{I1}/bis",{"dataUrl":IMG,"simulate":True,"simulatedHuid":"AB12CD"}); print("    huid added:", r["huid"], [x["text"] for x in r["bis"]["checks"]])
s,items=call("/shop/stock/items?bucket=old_unmelted"); print("old to melt:", [(i["description"],i["netMg"],i["purity"]) for i in items])
s,m=call("/shop/stock/melts",{"itemIds":[i["id"] for i in items],"weightDataUrl":IMG,"reportDataUrl":IMG,"simulate":True}); ok(s,m,"melt check"); print("   ", m)
s,summ=call("/shop/stock/summary"); print("summary:", [(b["label"],b["count"],b["net"],b["fine"]) for b in summ["buckets"] if b["count"]], "own fine", summ["ownFine"], "exposure", summ["exposure"][1], "gst", summ["gst"], "hallmarked", summ["hallmarked"])
s,h=call("/shop/stock/items?huid=yes"); print("HUID pieces:", [(i["huid"],i["bucket"]) for i in h]); s,h=call("/shop/stock/items?huid=no"); print("non-HUID:", len(h))
# ---- GOLD OUT ----
s,lot=call("/shop/stock/items?bucket=melted"); LOT=lot[0]["id"]
s,g=call("/shop/gold-out",{"destination":"karigar","partyName":"Ramesh","partyPhone":"9811111111","purpose":"make 2 bangles","itemIds":[LOT],"expectedBack":"2026-12-10","allowedLossG":"0.100","weightDataUrl":IMG,"simulate":True}); ok(s,g,"sent to karigar"); print("    out",g["out"],"overdue",g["overdue"])
s,g2=call(f"/shop/gold-out/{g['id']}/return",{"weightDataUrl":IMG,"simulate":True,"simulatedGrams":float(g["out"])-0.5,"note":"2 bangles"}); print("    back:", g2["status"], "loss", g2["loss"], "allowed", g2["allowedLoss"])
s,g3=call("/shop/gold-out",{"destination":"hallmarking","partyName":"Sri Sai Hallmarking","purpose":"hallmark","itemIds":[I1],"weightDataUrl":IMG,"simulate":True})
s,g4=call(f"/shop/gold-out/{g3['id']}/return",{"weightDataUrl":IMG,"simulate":True,"simulatedGrams":float(g3["out"]),"huids":{I1:"XY99ZZ"}}); print("hallmarking back:", g4["status"], g4["items"])
s,mv=call("/shop/stock/moves"); print("moves logged:", len(mv)); [print("   ",m["from"],"→",m["to"],m["net"],m["reason"]) for m in mv[:5]]
s,p=call(f"/shop/customers/{C}"); print("profile deals:", [(d["mode"],d["status"]) for d in p["deals"]], "loans:", [(l["status"]) for l in p["loans"]])
