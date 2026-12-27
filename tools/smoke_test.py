import asyncio
import sys

from playwright.async_api import async_playwright

URL = "http://127.0.0.1:8000/?v=smoke1"


async def main() -> int:
    async with async_playwright() as p:
        browser = await p.chromium.launch(
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--no-sandbox"]
        )
        page = await browser.new_page(viewport={"width": 800, "height": 450}, device_scale_factor=1)
        errors = []
        page.on("pageerror", lambda e: errors.append("PAGEERROR " + str(e)))
        page.on("console", lambda m: errors.append("CONSOLE " + m.text) if m.type == "error" else None)
        try:
            await page.goto(URL, wait_until="domcontentloaded", timeout=60000)
            await page.wait_for_function("window.__game && window.__game.ready === true", timeout=120000)
            await page.wait_for_timeout(2000)

            start = await page.evaluate("() => window.__game.stats()")
            assert start["papers"] == 14 and start["cash"] == 0, start

            first = await page.evaluate("() => window.__game.deliveries()[0]")
            await page.evaluate("([x, z]) => window.__game.teleport(x, z, 1.57)", [first["x"], first["z"]])
            await page.wait_for_timeout(800)
            await page.keyboard.press("e")
            await page.wait_for_timeout(1200)

            delivered = await page.evaluate("() => window.__game.stats()")
            assert delivered["papers"] == 13 and delivered["cash"] == 5, delivered
            assert not errors, errors[-10:]

            print("SMOKE_OK", {"start": start, "delivered": delivered})
            return 0
        finally:
            await browser.close()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
