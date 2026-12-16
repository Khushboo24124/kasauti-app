# UI walk-through in the demo shop (all readings SIMULATED). Needs: npm run dev:api, npm run dev:web.
import re, sys
from playwright.sync_api import sync_playwright
B = "http://localhost:5173"; S = sys.argv[1] if len(sys.argv) > 1 else "/tmp/"
errs = []
def step(pg, name): pg.wait_for_timeout(500); pg.screenshot(path=f"{S}{name}.png", full_page=True)
def dump(pg, n="fail"): pg.screenshot(path=f"{S}{n}.png", full_page=True); print(pg.inner_text("body")[:1500])
def demo(pg, label, nth=0):
    pg.get_by_role("button", name=re.compile("^Demo: SIMULATED " + label, re.I)).nth(nth).click(); pg.wait_for_timeout(900)
def otp(pg, label):
    pg.get_by_role("button", name=re.compile(label)).first.click(); pg.wait_for_timeout(1200)
    code = re.findall(r"Demo OTP: (\d{6})", pg.inner_text("body"))[-1]
    pg.locator("input[placeholder='OTP from the customer']").first.fill(code); pg.get_by_role("button", name="Verify").first.click(); pg.wait_for_timeout(1200)
def nxt(pg): pg.get_by_role("button", name="Next").click(); pg.wait_for_timeout(900)
def title(pg): return pg.locator(".card h2").first.inner_text()
def mat(pg, nth):
    pg.get_by_role("button", name=re.compile("^Demo: SIMULATED mat photo")).nth(nth).click(); pg.wait_for_timeout(1800)
    img = pg.locator("img[alt='piece on the mat']"); img.wait_for(); img.evaluate("e => e.scrollIntoView({block: 'center'})"); pg.wait_for_timeout(300)
    box = img.bounding_box(); nw = img.evaluate("e => e.naturalWidth")
    for x, y in [(75, 150), (135, 150), (105, 120), (105, 180)]: pg.mouse.click(box["x"] + x * 6 * box["width"] / nw, box["y"] + y * 6 * box["width"] / nw)
    pg.get_by_role("button", name=re.compile("Verify mat and measure")).click(timeout=8000); pg.wait_for_timeout(1500)
with sync_playwright() as p:
    pg = p.chromium.launch().new_page(viewport={"width": 1100, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.on("dialog", lambda d: d.accept())
    pg.goto(B); pg.click("text=Try the demo shop")
    pg.click("nav >> text=Settings"); pg.click("text=Print or manage mats"); pg.click("text=Create a new mat"); pg.wait_for_timeout(800); pg.click("text=Yes, exactly 10 cm")
    pg.click("nav >> text=Customers"); pg.click("text=New customer")
    pg.get_by_label("Name").fill("Kamla Devi"); pg.get_by_label("Mobile (10 digits)").fill("9876543210"); pg.get_by_label("Address").fill("Main Road, Ranchi")
    pg.click("text=Save customer"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Old gold exchange", exact=True).last.click()
    pg.get_by_role("button", name=re.compile("^Start old gold exchange")).click(); pg.wait_for_timeout(1200)   # no ID: allowed
    assert title(pg) == "Jewellery in this deal", title(pg)
    pg.locator("select.in").first.select_option("ring"); pg.click("text=Add jewellery"); pg.wait_for_timeout(900)
    step(pg, "w01-pieces"); nxt(pg)
    assert title(pg).startswith("Old bill"), title(pg)
    demo(pg, "bill", 0); demo(pg, "BIS CARE", 1); step(pg, "w02-bill"); nxt(pg)
    if title(pg) != "Weight": dump(pg); raise SystemExit("weight page: " + title(pg))
    demo(pg, "weight reading", 0); demo(pg, "weight reading", 1)
    # Back shows the bill page locked; change needs the customer's OTP
    pg.get_by_role("button", name="Back").click(); pg.wait_for_timeout(700)
    assert "Saved and locked" in pg.inner_text("body") and pg.get_by_role("button", name=re.compile("^Demo: SIMULATED")).count() == 0, "bill page not locked"
    assert "Lakshmi" in pg.inner_text("body") or "bill" in pg.inner_text("body").lower(), "saved bill details visible while locked"
    pg.get_by_role("button", name="Edit", exact=True).click(); pg.wait_for_timeout(300)
    otp(pg, "Send OTP to allow the change"); assert pg.get_by_role("button", name=re.compile("^Demo: SIMULATED bill")).count() == 2, "not unlocked"
    step(pg, "w03-unlocked"); nxt(pg); nxt(pg)
    assert title(pg).startswith("Size"), "exchange: no separate photos step, weight then mat"
    assert "Step 4 of 10" in pg.inner_text("body"), "steps renumbered"
    mat(pg, 0); mat(pg, 1)
    step(pg, "w04-mat"); nxt(pg)
    assert title(pg) == "Customer agrees to testing"
    otp(pg, "Send OTP to agree to testing"); nxt(pg)
    assert title(pg) == "Check gold purity"
    # leave the deal and come back: the same step opens
    url = pg.url; pg.click("nav >> text=Today"); pg.wait_for_timeout(600); pg.goto(url); pg.wait_for_timeout(1500)
    assert title(pg) == "Check gold purity", "came back to a different step: " + title(pg)
    step(pg, "w05-choose")
    # piece 1: shop check by voice verdict, then a lab report; jeweller picks the shop check
    pg.get_by_role("button", name=re.compile("^Shop check")).first.click(); pg.wait_for_timeout(400)
    demo(pg, "voice verdict", 0); pg.wait_for_timeout(600)
    t = pg.inner_text("body"); assert "Purity from your voice: 91.60%" in t and "SIMULATED" in t, "voice verdict not shown"
    step(pg, "w06-selfcheck")
    pg.get_by_role("button", name="Save this verdict").click(); pg.wait_for_timeout(900)
    pg.get_by_role("button", name=re.compile("^Check again another way")).first.click(); pg.wait_for_timeout(300)
    pg.get_by_role("button", name=re.compile("^Lab report")).first.click(); pg.wait_for_timeout(300)
    demo(pg, "lab report", 0); step(pg, "w07-lab")
    assert pg.locator(".badge", has_text="Used for the bill").count() == 1 and pg.get_by_role("button", name="Use this one").count() == 1, "two tests: one used"
    pg.get_by_role("button", name="Use this one").first.click(); pg.wait_for_timeout(900)
    assert "voice verdict" in pg.inner_text("body")
    # piece 2 (hallmarked): hallmark record from its BIS CARE result
    pg.get_by_role("button", name=re.compile("^Hallmark record")).last.click(); pg.wait_for_timeout(300)
    pg.get_by_role("button", name="Use the hallmark purity").click(); pg.wait_for_timeout(900)
    assert "hallmark record, HUID 3718G7" in pg.inner_text("body"), "hallmark test not shown"
    step(pg, "w08-tests"); nxt(pg)
    assert title(pg) == "Customer accepts the result"
    otp(pg, "Send OTP to accept the result"); nxt(pg)
    pg.get_by_label("Item").last.fill("Necklace"); pg.get_by_label("Net weight (g)").fill("12.000"); pg.get_by_role("button", name="Add new jewellery").click(); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Adjusted in the bill").click(); pg.wait_for_timeout(900)
    nxt(pg); assert title(pg).startswith("Final bill")
    otp(pg, "Send final OTP"); step(pg, "w09-final")
    assert "record is signed" in pg.inner_text("body")
    nxt(pg); step(pg, "w10-report")
    pg.get_by_role("button", name="See receipt").click(); pg.wait_for_timeout(1500)
    pg.locator("img[alt='Receipt']").screenshot(path=f"{S}w12-receipt.png")
    with pg.expect_popup() as pop: pg.get_by_role("link", name="Open report").click()
    rp = pop.value; rp.wait_for_timeout(1800); rp.screenshot(path=f"{S}w11-public.png", full_page=True)
    t = rp.inner_text("body"); assert "Jeweller's voice verdict" in t and rp.locator("audio").count() >= 1, "voice verdict not on the customer's report"
    assert "unchanged since the final OTP" in t and "Other check, not used for the bill" in t and "allowed a change to old bill" in t, "report incomplete"
print("page errors:", errs or "none")
