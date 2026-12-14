"""Chromium UI + actual HTTP host through test-only Python fetch bridge.
Native loopback browser navigation is blocked in the execution environment.
No mocked robot state or command results; browser-origin enforcement is tested separately in Node.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import Popen, PIPE
from urllib.request import urlopen, Request
from urllib.error import HTTPError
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
        def fetch_bridge(path,method,body):
            assert path in ['/api/state','/api/control']
            req=Request(url+path,data=body.encode() if body is not None else None,method=method,headers={'Origin':url,'Content-Type':'application/json','X-One-Request':'control'})
            try:
                with urlopen(req,timeout=5) as r: return {'status':r.status,'body':r.read().decode()}
            except HTTPError as e: return {'status':e.code,'body':e.read().decode()}
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage']); errors=[]
            def connect():
                page=browser.new_page(viewport={'width':1000,'height':800});page.on('pageerror',lambda e:errors.append(str(e)));page.expose_function('testFetchBridge',fetch_bridge)
                page.evaluate("() => {window.fetch=async(path,opts={})=>{const r=await testFetchBridge(path,opts.method??'GET',opts.body??null);return new Response(r.body,{status:r.status});};}")
                page.set_content((root/'live.html').read_text(),wait_until='load');page.wait_for_function("document.querySelector('#identity').textContent.length>0",timeout=10000);return page
            page=connect();identity=page.locator('#identity').inner_text();page.locator('[data-body=desktop]').click();page.wait_for_function("document.querySelector('[data-body=desktop]').classList.contains('active')")
            page.locator('#command').fill('say persistent hello');page.locator('#commandform button[data-control]').click();page.wait_for_function("document.querySelector('#message').textContent.includes('persistent hello')")
            before=float(page.locator('#time').inner_text());page.close();sleep(1);page=connect();assert page.locator('#identity').inner_text()==identity;assert float(page.locator('#time').inner_text())>before;assert 'persistent hello' in page.locator('#message').inner_text();assert not errors,errors;page.screenshot(path=str(root/'live-browser-check.png'));browser.close();print('PASS: injected HTML and test-only fetch bridge to real Node HTTP service; real task, body switch, identity and receipt after browser close/reopen; no JS errors. Native browser navigation/network not validated.')
    finally:
        proc.terminate();proc.communicate(timeout=10)
