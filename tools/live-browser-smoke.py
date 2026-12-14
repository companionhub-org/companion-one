"""Real loopback browser test; does not fake fetch or persistence. Needs Playwright/Chromium."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import Popen, PIPE
from urllib.request import urlopen
from time import sleep
from socket import socket
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with socket() as s:
    s.bind(('127.0.0.1',0)); port=s.getsockname()[1]
url=f'http://127.0.0.1:{port}'
with TemporaryDirectory() as directory:
    proc=Popen(['node','server/runtime-server.mjs','--dir',directory,'--port',str(port),'--no-autonomy'],cwd=root,stdout=PIPE,stderr=PIPE)
    try:
        for _ in range(50):
            try:
                urlopen(url+'/api/state',timeout=1).close();break
            except OSError: sleep(.1)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage'])
            errors=[]
            def connect():
                page=browser.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto(url,timeout=10000);page.wait_for_function("document.querySelector('#identity').textContent.length>0",timeout=10000);return page
            page=connect();identity=page.locator('#identity').inner_text();page.locator('[data-body=desktop]').click();page.wait_for_function("document.querySelector('[data-body=desktop]').classList.contains('active')")
            page.locator('#command').fill('say persistent hello');page.locator('#commandform button[data-control]').click();page.wait_for_function("document.querySelector('#message').textContent.includes('persistent hello')")
            before=float(page.locator('#time').inner_text());page.close();sleep(1.5);page=connect();assert page.locator('#identity').inner_text()==identity;assert float(page.locator('#time').inner_text())>before;assert 'persistent hello' in page.locator('#message').inner_text();assert not errors,errors;browser.close();print('PASS: actual loopback HTTP, same identity after browser close/reopen, autonomous clock, task and receipt, no JS errors.')
    finally:
        proc.terminate();proc.communicate(timeout=10)
