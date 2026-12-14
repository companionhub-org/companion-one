"""Real Chromium profile persistence; no localStorage shim. Uses local HTML file."""
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
url=(root/'index.html').as_uri()
with TemporaryDirectory(prefix='one-profile-') as directory, sync_playwright() as p:
    def launch():
        ctx=p.chromium.launch_persistent_context(directory, executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
        page=ctx.pages[0]; errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url,wait_until='load');page.wait_for_function("document.querySelector('#run').textContent==='Pause'",timeout=10000)
        page.locator('#run').click();page.locator('#inspector').click();return ctx,page,errors
    def cmd(page,text):
        page.locator('#command').fill(text);page.locator('#commandform button:not([type=button])').click();return page.locator('#userfeedback').inner_text()
    ctx,page,errors=launch()
    page.locator('#autonomy').uncheck();cmd(page,'запомни факт цвет = зелёный');cmd(page,'зарядись');page.locator('#save').click();assert 'saved' in page.locator('#userfeedback').inner_text().lower();assert page.evaluate("localStorage.getItem('companion-one-development:0') || localStorage.getItem('companion-one-development:1')");assert not errors,errors;ctx.close()
    ctx,page,errors=launch();assert 'зелёный' in cmd(page,'факт цвет');assert page.evaluate("[0,1].some(i=>JSON.parse(localStorage.getItem('companion-one-development:'+i)||'null')?.record?.portable?.state?.goals?.some(g=>g.label==='Recharge'&&g.scope==='device'))");assert not errors,errors;ctx.close()
    print('PASS: local file navigation, native localStorage, persistent Chromium profile across process restart, fact and device-scoped recharge goal, no uncaught JS errors.')
