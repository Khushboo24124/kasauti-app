# UI walk-through in the demo shop (all readings SIMULATED). Needs: npm run dev:api, npm run dev:web.
import re, sys
from playwright.sync_api import sync_playwright
B = "http://localhost:5173"; S = sys.argv[1] if len(sys.argv) > 1 else "/tmp/"
errs = []
def step(pg, name): pg.wait_for_timeout(600); pg.screenshot(path=f"{S}{name}.png", full_page=True)
def demo(pg, label):
    pg.get_by_role("button", name=re.compile("^Demo: SIMULATED " + label, re.I)).first.click(); pg.wait_for_timeout(1000)
def otp(pg, label):
    pg.get_by_role("button", name=re.compile(label)).first.click(); pg.wait_for_timeout(1200)
    code = re.findall(r"Demo OTP: (\d{6})", pg.inner_text("body"))[-1]
    pg.locator("input[placeholder='OTP from the customer']").first.fill(code); pg.get_by_role("button", name="Verify").first.click(); pg.wait_for_timeout(1200)
def piece(pg, label): pg.get_by_role("button", name=re.compile("^" + re.escape(label))).first.click(); pg.wait_for_timeout(400)
def mat(pg, pts_mm):
    demo(pg, "mat photo"); pg.wait_for_timeout(1500)
    img = pg.locator("img[alt='piece on the mat']"); img.wait_for(); img.evaluate("e => e.scrollIntoView({block: 'center'})"); pg.wait_for_timeout(300)
    box = img.bounding_box(); nw = img.evaluate("e => e.naturalWidth")
    for x, y in pts_mm: pg.mouse.click(box["x"] + x * 6 * box["width"] / nw, box["y"] + y * 6 * box["width"] / nw)
    pg.get_by_role("button", name=re.compile("Verify mat and measure")).click(timeout=8000); pg.wait_for_timeout(1500)
with sync_playwright() as p:
    pg = p.chromium.launch().new_page(viewport={"width": 1100, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.on("dialog", lambda d: d.accept())
    pg.goto(B); pg.click("text=Try the demo shop"); step(pg, "01-home")
    pg.click("nav >> text=Settings"); pg.get_by_label("22K selling rate").fill("12500"); pg.click("text=Save rates"); pg.wait_for_timeout(800)
    assert "Saved" in pg.inner_text("body"), "rates not saved"; step(pg, "02-settings")
    pg.click("text=Print or manage mats"); pg.click("text=Create a new mat"); pg.wait_for_timeout(800); pg.click("text=Yes, exactly 10 cm"); step(pg, "03-mat")
    pg.click("nav >> text=Customers"); pg.click("text=New customer")
    pg.get_by_label("Name").fill("Kamla Devi"); pg.get_by_label("Mobile (10 digits)").fill("9876543210"); pg.get_by_label("Address").fill("Main Road, Ranchi")
    pg.click("text=Save customer"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Old gold exchange", exact=True).last.click()
    assert pg.get_by_role("button", name=re.compile("^Start old gold exchange")).is_disabled(), "deal must need the ID"
    demo(pg, "ID"); step(pg, "04-profile")
    pg.check("text=Add a family co-pilot")
    pg.get_by_label("Family member's name").fill("Ravi"); pg.get_by_label("WhatsApp number").fill("9123456789"); pg.get_by_label("Relation").fill("son")
    pg.get_by_role("button", name=re.compile("^Start old gold exchange")).click(); pg.wait_for_timeout(1200)
    pg.locator("select.in").first.select_option("ring"); pg.click("text=Add jewellery"); pg.wait_for_timeout(1000)
    piece(pg, "1. Bangle"); demo(pg, "piece"); demo(pg, "piece"); demo(pg, "piece")
    pg.get_by_role("button", name="Remove").first.click(); pg.wait_for_timeout(1000)
    assert "2 photo(s)" in pg.inner_text("body"), "remove did not work"
    piece(pg, "2. Ring"); demo(pg, "piece"); demo(pg, "piece"); demo(pg, "BIS"); step(pg, "05-before-consent")
    otp(pg, "Send consent-to-test OTP"); step(pg, "06-consented")
    # piece 1: weight, mat, consent to melt, RAWA lab report
    piece(pg, "1. Bangle"); demo(pg, "weight reading")
    mat(pg, [(75, 150), (135, 150), (105, 120), (105, 180)])
    m = re.search(r"length ([\d.]+) mm · width ([\d.]+) mm", pg.inner_text("body")); assert m and abs(float(m[1]) - 60) <= 0.5 and abs(float(m[2]) - 60) <= 0.5, f"mat measure wrong: {m and m.groups()}"
    pg.click("text=Yes, it will be melted"); otp(pg, "Send consent-to-melt OTP")
    demo(pg, "RAWA lab report"); step(pg, "07-piece1")
    # piece 2: weight, mat, machine reading and video
    piece(pg, "2. Ring"); demo(pg, "weight reading")
    mat(pg, [(75, 150), (135, 150), (105, 120), (105, 180)])
    pg.get_by_role("button", name="Machine in the shop").click(); demo(pg, "machine reading"); demo(pg, "machine video")
    pg.get_by_label("Item").last.fill("Necklace"); pg.get_by_label("Net weight (g)").fill("12.000"); pg.get_by_role("button", name="Add new item").click(); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Adjusted in the bill").click(); pg.wait_for_timeout(900)
    otp(pg, "Send final OTP"); step(pg, "08-approved")
    assert "shop pays the customer" in pg.inner_text("body").lower() or "customer pays the shop" in pg.inner_text("body").lower(), "calculation missing"
    with pg.expect_popup() as pop: pg.get_by_role("link", name="Open report").click()
    rp = pop.value; rp.wait_for_timeout(1800); rp.screenshot(path=f"{S}09-report.png", full_page=True)
    t = rp.inner_text("body"); assert "unchanged since the final OTP" in t and "Consent to melt" in t, "report incomplete"
    pg.click("nav >> text=Stock"); step(pg, "10-stock")
    pg.click("nav >> text=Today"); step(pg, "11-today")
print("page errors:", errs or "none")
