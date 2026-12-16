# Customer app walk-through on a phone-size screen (demo shop, SIMULATED readings). Needs the local API and web.
import json, re, sys, time, base64, urllib.request
from playwright.sync_api import sync_playwright
B = "http://localhost:5173"; API = "http://localhost:8787/api"; S = sys.argv[1] if len(sys.argv) > 1 else "/tmp/"
N = [0]
def img(): N[0] += 1; return "data:image/jpeg;base64," + base64.b64encode(b"\xff\xd8\xff\xe0ui-cust-%d" % N[0]).decode()
def call(p, body=None, tk=None):
    h = {"content-type": "application/json", **({"authorization": "Bearer " + tk} if tk else {})}
    r = urllib.request.Request(API + p, data=json.dumps(body).encode() if body is not None else None, headers=h, method="POST" if body is not None else "GET")
    with urllib.request.urlopen(r) as x: return json.load(x)
SHOP = call("/auth/demo", {})["token"]
cu = call("/shop/customers", {"name": "Meena Kumari", "phone": "9822233344", "address": "Doranda, Ranchi"}, SHOP)
D = call("/shop/deals", {"customerId": cu["id"], "mode": "exchange", "itemKind": "chain"}, SHOP)["id"]
A = call(f"/shop/deals/{D}", tk=SHOP)["data"]["articles"][0]["id"]
for k in ("photo", "photo", "weight"): call(f"/shop/deals/{D}/evidence", {"articleId": A, "kind": k, "dataUrl": img(), "simulate": True}, SHOP)
code = call("/shop/settings", tk=SHOP)["qrCode"]
errs = []
def shot(pg, n): pg.wait_for_timeout(500); pg.screenshot(path=f"{S}{n}.png", full_page=True)
with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={"width": 390, "height": 844})
    pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: m.type == "error" and "503" not in m.text and errs.append(m.text))
    pg.on("dialog", lambda d: d.accept())
    pg.goto(B); pg.click("text=I am a customer: see my gold records"); pg.wait_for_timeout(500)
    pg.get_by_label("Your name").fill("Meena Kumari"); pg.get_by_label("Mobile number").fill("9822233344"); pg.get_by_label("Address").fill("Doranda, Ranchi")
    shot(pg, "c01-login"); pg.click("text=Send OTP"); pg.wait_for_timeout(900)
    otp = re.search(r"Demo OTP: (\d{6})", pg.inner_text("body")).group(1)
    pg.get_by_label("OTP").fill(otp); shot(pg, "c02-otp"); pg.click("text=Verify and open my records"); pg.wait_for_timeout(1500)
    body = pg.inner_text("body"); assert "Namaste, Meena Kumari" in body and "Sri Lakshmi Jewellers" in body and "New" in body, body[:600]
    shot(pg, "c03-records")
    pg.locator("select[aria-label]").first.select_option("hi"); pg.wait_for_timeout(400)
    assert "मेरे रिकॉर्ड" in pg.inner_text("body") and "नमस्ते" in pg.inner_text("body"), "Hindi not shown"; shot(pg, "c03b-hindi")
    pg.locator("select[aria-label]").first.select_option("kn"); pg.wait_for_timeout(300); assert "ನನ್ನ ದಾಖಲೆಗಳು" in pg.inner_text("body"), "Kannada not shown"
    pg.locator("select[aria-label]").first.select_option("bn"); pg.wait_for_timeout(300); assert "আমার রেকর্ড" in pg.inner_text("body"), "Bengali not shown"
    pg.locator("select[aria-label]").first.select_option("en"); pg.wait_for_timeout(300)
    pg.locator(".tile").first.click(); pg.wait_for_timeout(1500)
    assert "Something looks wrong" in pg.inner_text("body"); shot(pg, "c04-record")
    pg.click("text=Something looks wrong? Tell the shop"); pg.locator("select", has=pg.locator("option", has_text="The whole record")).select_option(index=1)
    pg.locator("textarea").fill("The weight photo does not look like my chain"); pg.click("text=Send to the shop"); pg.wait_for_timeout(1200)
    assert "Waiting for the shop's reply" in pg.inner_text("body"); shot(pg, "c05-concern")
    k = [x for x in call("/shop/concerns", tk=SHOP) if x["dealId"] == D][0]
    call(f"/shop/concerns/{k['id']}/reply", {"reply": "We will weigh it again in front of you"}, SHOP)
    call(f"/shop/deals/{D}/evidence", {"articleId": A, "kind": "photo", "dataUrl": img(), "simulate": True}, SHOP)
    pg.wait_for_timeout(6500); t = pg.inner_text("body")
    assert "We will weigh it again" in t and "New ·" in t, "live update missing"; shot(pg, "c06-live-update")
    pg.click("nav >> text=At the counter"); pg.wait_for_timeout(500); shot(pg, "c07-counter")
    pg.get_by_placeholder("Or type the shop code").fill(code); pg.click("text=Open"); pg.wait_for_timeout(2000)
    assert "Going on now" in pg.inner_text("body"); shot(pg, "c08-shop")
    pg.get_by_role("button", name="Ask the assistant").click(); pg.wait_for_timeout(400); shot(pg, "c09-assistant")
    pg.get_by_role("button", name="What is HUID?").click() if pg.get_by_role("button", name="What is HUID?").count() else pg.locator(".chip").first.click()
    pg.wait_for_timeout(2500); t = pg.inner_text("body"); assert ("not set up yet" in t) or ("HUID" in t), t[-400:]; shot(pg, "c10-assistant-answer")
    # jeweller side: the customer's message on the deal, and the shop QR
    jw = br.new_page(viewport={"width": 1100, "height": 900}); jw.on("pageerror", lambda e: errs.append(str(e)))
    jw.goto(B); jw.evaluate(f"localStorage.setItem('kasauti.session', '{SHOP}')"); jw.goto(f"{B}/deals/{D}"); jw.wait_for_timeout(1500)
    assert "Customer says something looks wrong" in jw.inner_text("body"); shot(jw, "c11-jeweller-message")
    jw.goto(f"{B}/settings"); jw.wait_for_timeout(1500); assert "Your shop QR" in jw.inner_text("body"); jw.locator(".shop-qr").screenshot(path=f"{S}c12-shop-qr.png")
    # sign out: the sign-in page offers the jeweller login too
    pg.goto(B + "/me"); pg.wait_for_timeout(800); pg.get_by_role("button", name="Sign out").click(); pg.wait_for_timeout(600)
    pg.click("text=I am a jeweller: shop login"); pg.wait_for_timeout(600); assert "Try the demo shop" in pg.inner_text("body"), "jeweller login not reached"
print("page errors:", errs or "none")
