# UI walk-through in the demo shop (all readings SIMULATED). Needs: npm run dev:api, npm run dev:web.
import re, sys
from playwright.sync_api import sync_playwright
B = "http://localhost:5173"; S = sys.argv[1] if len(sys.argv) > 1 else "/tmp/"
errs = []
def step(pg, name): pg.wait_for_timeout(700); pg.screenshot(path=f"{S}{name}.png", full_page=True)
def demo(pg, label): pg.get_by_role("button", name=re.compile("^Demo: SIMULATED " + label, re.I)).first.click(); pg.wait_for_timeout(900)
def otp(pg, label):
    pg.get_by_role("button", name=re.compile(label)).click(); pg.wait_for_timeout(1200)
    code = re.search(r"Demo OTP: (\d{6})", pg.inner_text("body")).group(1)
    pg.fill("input[placeholder='OTP from the customer']", code); pg.get_by_role("button", name="Verify").click(); pg.wait_for_timeout(1200)
def taps(pg, pts):
    img = pg.locator("img[alt='piece on the scale']"); img.wait_for(); img.evaluate("e => e.scrollIntoView({block: 'center'})"); pg.wait_for_timeout(300); box = img.bounding_box()
    nw = pg.evaluate("() => document.querySelector(\"img[alt='piece on the scale']\").naturalWidth")
    for x, y in pts: pg.mouse.click(box["x"] + x * box["width"] / nw, box["y"] + y * box["width"] / nw)
    try: pg.get_by_role("button", name="Verify scale and measure").click(timeout=8000)
    except Exception:
        t = pg.inner_text("body"); i = t.find("7. Size"); print(t[i:i+500]); pg.screenshot(path=f"{S}fail.png", full_page=True); raise
    pg.wait_for_timeout(1200)
with sync_playwright() as p:
    pg = p.chromium.launch().new_page(viewport={"width": 1100, "height": 900})
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
    pg.goto(B); pg.click("text=Try the demo shop"); step(pg, "01-home")
    pg.click("nav >> text=Customers"); pg.click("text=New customer")
    pg.get_by_label("Name").fill("Kamla Devi"); pg.get_by_label("Mobile (10 digits)").fill("9876543210"); pg.get_by_label("Address").fill("Main Road, Ranchi")
    pg.click("text=Save customer"); pg.wait_for_timeout(900)
    demo(pg, "ID"); step(pg, "02-profile")
    pg.get_by_role("button", name="Old gold exchange").click(); pg.check("text=Add a family co-pilot")
    pg.get_by_label("Family member's name").fill("Ravi"); pg.get_by_label("WhatsApp number").fill("9123456789"); pg.get_by_label("Relation").fill("son")
    pg.get_by_role("button", name=re.compile("^Start old gold exchange")).click(); pg.wait_for_timeout(1200)
    demo(pg, "bill"); demo(pg, "piece"); demo(pg, "piece"); demo(pg, "BIS"); step(pg, "03-desk-before-otp1")
    otp(pg, "Send first OTP"); step(pg, "04-after-otp1")
    demo(pg, "weight reading")
    demo(pg, "scale"); taps(pg, [(720, 336), (960, 336), (840, 216), (840, 456)])
    demo(pg, "scale"); taps(pg, [(840, 240), (840, 270)])
    demo(pg, "lab report"); step(pg, "05-tested")
    pg.get_by_label("Item").last.fill("Necklace"); pg.get_by_label("Net weight (g)").fill("12.000"); pg.get_by_role("button", name="Add new item").click(); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Adjusted in the bill").click(); pg.wait_for_timeout(900)
    otp(pg, "Send final OTP"); step(pg, "06-approved")
    body = pg.inner_text("body")
    assert "customer pays the shop" in body.lower(), "calculation missing"
    with pg.expect_popup() as pop: pg.get_by_role("link", name="Open report").click()
    rp = pop.value; rp.wait_for_timeout(1500); rp.screenshot(path=f"{S}07-report.png", full_page=True)
    assert "unchanged since the final OTP" in rp.inner_text("body"), "signature not verified"
    pg.click("nav >> text=Stock"); step(pg, "08-stock")
    pg.click("text=Melt check"); pg.locator("input[type=checkbox]").first.check(); demo(pg, "melt"); step(pg, "09-melt")
    pg.click("nav >> text=Gold out"); pg.click("text=Send gold out"); pg.get_by_label("Name").fill("Ramesh"); pg.get_by_label("Purpose").fill("make 2 bangles")
    pg.locator("input[type=checkbox]").first.check(); demo(pg, "weight"); step(pg, "10-goldout")
    pg.click("nav >> text=HUID"); step(pg, "11-huid")
    pg.click("nav >> text=Settings"); pg.click("text=Print or manage scales"); pg.click("text=Create a new scale sheet"); step(pg, "12-scale")
    pg.click("nav >> text=Today"); step(pg, "13-today")
    # gold loan for the same customer, then full payment and release
    pg.click("nav >> text=Customers"); pg.click("text=Kamla Devi"); pg.wait_for_timeout(900)
    pg.get_by_role("button", name="Gold loan (girvi)").click(); pg.get_by_role("button", name=re.compile("^Start gold loan")).click(); pg.wait_for_timeout(1200)
    demo(pg, "bill"); demo(pg, "piece"); demo(pg, "piece"); demo(pg, "video")
    otp(pg, "Send first OTP"); demo(pg, "weight reading")
    demo(pg, "scale"); taps(pg, [(720, 336), (960, 336), (840, 216), (840, 456)])
    demo(pg, "scale"); taps(pg, [(840, 240), (840, 270)])
    pg.get_by_role("button", name="Machine in the shop").click(); demo(pg, "machine reading"); demo(pg, "machine video")
    otp(pg, "Send final OTP"); step(pg, "14-loan-approved")
    assert "shop lends the customer" in pg.inner_text("body").lower()
    pg.click("text=payments and loan record"); pg.wait_for_timeout(1000)
    pg.click("text=Fill full amount"); pg.click("text=Save payment"); pg.wait_for_timeout(1000); step(pg, "15-loan-paid")
    pg.click("text=Pledge record and release"); pg.wait_for_timeout(1000)
    demo(pg, "weight at release"); demo(pg, "release photo")
    otp(pg, "Send release OTP"); step(pg, "16-released")
    assert "Released to the customer" in pg.inner_text("body")
print("page errors:", errs or "none")
