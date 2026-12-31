import asyncio
import sys

from playwright.async_api import async_playwright

URL = "http://127.0.0.1:8000/?v=route1"


async def main() -> int:
    async with async_playwright() as p:
        browser = await p.chromium.launch(
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"]
        )
        page = await browser.new_page(
            viewport={"width": 390, "height": 844},
            device_scale_factor=2,
            is_mobile=True,
            has_touch=True,
        )
        errors = []
        page.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        page.on("console", lambda m: errors.append("CONSOLE " + m.text) if m.type == "error" else None)
        try:
            await page.goto(URL, wait_until="domcontentloaded", timeout=60000)
            await page.wait_for_function("window.__game && window.__game.ready === true", timeout=120000)
            await page.wait_for_timeout(1500)

            dels = await page.evaluate("() => window.__game.deliveries()")
            assert len(dels) == 14, len(dels)

            dbg = await page.evaluate("() => window.__game.deliveryDebug()")
            assert len(dbg) == 14, len(dbg)
            assert all(d["marker"] and d["setback"] is not None and 6 <= d["setback"] <= 12 for d in dbg), dbg
            stats0 = await page.evaluate("() => window.__game.stats()")
            assert stats0["routeHouses"] == 14, stats0
            assert stats0["landmarks"] == 3, stats0
            assert stats0["sidewalks"] > 100, stats0
            assert stats0["mailboxes"] == 14, stats0
            assert stats0["fences"] > 0, stats0
            assert stats0["trees"] > 0, stats0
            assert stats0["markers"] == 14, stats0
            assert stats0["rings"] == 14, stats0

            for d in dels:
                await page.evaluate("([x, z]) => window.__game.teleport(x, z, 1.57)", [d["x"], d["z"]])
                await page.wait_for_timeout(250)
                await page.tap("#deliverBtn")
                await page.wait_for_timeout(300)
            await page.wait_for_timeout(1500)

            st = await page.evaluate("() => ({ papers: window.__game.stats().papers, cash: window.__game.stats().cash, completeHidden: document.getElementById('complete').hidden, completeText: document.getElementById('complete').textContent })")
            assert st["papers"] == 0 and st["cash"] == 70, st
            assert not st["completeHidden"], st
            assert "Route complete" in st["completeText"] and "$70" in st["completeText"], st["completeText"]

            await page.tap("#completeReset")
            await page.wait_for_timeout(1200)
            rst = await page.evaluate("() => ({ papers: window.__game.stats().papers, cash: window.__game.stats().cash, completeHidden: document.getElementById('complete').hidden })")
            assert rst["papers"] == 14 and rst["cash"] == 0 and rst["completeHidden"], rst
            assert not errors, errors[-10:]

            print("MOBILE_ROUTE_SMOKE_OK", {"delivered": st, "reset": rst})
            return 0
        finally:
            await browser.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))