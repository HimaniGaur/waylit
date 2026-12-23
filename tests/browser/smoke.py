"""Optional end-to-end smoke test; run from the repository root with a built demo."""
from pathlib import Path
from tempfile import TemporaryDirectory
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from playwright.sync_api import sync_playwright, expect
import functools
import re
import os
with TemporaryDirectory() as tmp:
    Path(tmp,"waylit").symlink_to(Path("dist/demo").resolve(),target_is_directory=True)
    server=ThreadingHTTPServer(("127.0.0.1",0), functools.partial(SimpleHTTPRequestHandler,directory=tmp))
    Thread(target=server.serve_forever,daemon=True).start()
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=os.environ.get("WAYLIT_CHROME"),args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu","--no-zygote"])
        for width,height in [(1280,900),(390,844)]:
            page=browser.new_page(viewport={"width":width,"height":height})
            errors = []
            failures = []
            page.on("pageerror",lambda err:errors.append(str(err)))
            page.on("requestfailed",lambda req:failures.append(req.url))
            page.on("response",lambda res:failures.append(f"{res.status} {res.url}") if res.status>=400 else None)
            page.goto(f"http://127.0.0.1:{server.server_port}/waylit/")
            result=page.locator(".results")
            recommend=result.locator("article.recommended")
            expect(recommend).to_contain_text("Route B")
            result.get_by_role("tab",name=re.compile("Shortest walk",re.I)).click()
            expect(recommend).to_contain_text("Route A")
            expect(recommend).to_contain_text("Duration only")
            expect(result.locator(".meter")).to_have_count(0)
            sim=page.get_by_role("region",name="Synthetic route scenario simulator")
            rec=sim.locator(".scenario-sim__recommendation")
            expect(rec).to_contain_text("Route B is the top match")
            sim.get_by_role("slider",name="Maximum additional travel time").fill("3")
            expect(rec).to_contain_text("Route A is the top match")
            sim.get_by_role("tab",name=re.compile("Road closure")).click()
            expect(rec).to_contain_text("Route C is the top match")
            sim.get_by_text("Show route-by-route scores and evidence").click()
            expect(sim.locator(".scenario-sim__route.is-closed")).to_contain_text("Route B")
            expect(sim.locator(".scenario-sim__route.is-closed")).to_contain_text("excluded before scoring")
            sim.get_by_role("checkbox",name="Route B is marked closed").uncheck()
            expect(rec).to_contain_text("Route B is the top match")
            sim.get_by_role("tab",name=re.compile("Incomplete data")).click()
            expect(rec).to_contain_text("Route A is the top match")
            expect(rec).to_contain_text("provisional")
            expect(sim.locator(".scenario-sim__observation.is-stale")).to_contain_text("95%")
            expect(sim.locator(".scenario-sim__observation.is-missing")).to_contain_text("Unknown")
            sim.get_by_role("checkbox",name="Route B's lighting observation is current").check()
            expect(rec).to_contain_text("Route B is the top match")
            expect(rec).to_contain_text("provisional")
            sim.get_by_role("tab",name=re.compile("Shortest route")).click()
            expect(rec).to_contain_text("Route A is the top match")
            expect(rec).to_contain_text("No environmental superiority")
            assert not errors, errors
            assert not failures, failures
            print(f"PASS: {width}x{height} static subpath, presets, detour, closure, stale/current observation, shortest-only, no browser errors or network failures")
            page.close()
        browser.close()
    server.shutdown()
