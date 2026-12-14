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
import json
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
        submitted=[]
        def fetch_bridge(path,method,body,request_id):
            assert path in ['/api/state','/api/control']
            headers={'Origin':url,'Content-Type':'application/json','X-One-Request':'control'}
            if request_id: headers['X-One-Request-Id']=request_id
            req=Request(url+path,data=body.encode() if body is not None else None,method=method,headers=headers)
            try:
                with urlopen(req,timeout=5) as r: result={'status':r.status,'body':r.read().decode()}
                if body and json.loads(body).get('text')=='say persistent hello':
                    submitted.append(request_id)
                    if len(submitted)==1:return {'lost':True}
                return result
            except HTTPError as e: return {'status':e.code,'body':e.read().decode()}
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage']); errors=[]
            def connect():
                page=browser.new_page(viewport={'width':1000,'height':800});page.on('pageerror',lambda e:errors.append(str(e)));page.expose_function('testFetchBridge',fetch_bridge)
                page.evaluate("() => {if(!crypto.randomUUID){let n=0;Object.defineProperty(crypto,'randomUUID',{value:()=>'test-only-recovery-'+(++n)});}window.fetch=async(path,opts={})=>{const r=await testFetchBridge(path,opts.method??'GET',opts.body??null,opts.headers?.['X-One-Request-Id']??null);if(r.lost)throw new Error('test: response lost after commit');return new Response(r.body,{status:r.status});};}")
                page.set_content((root/'live.html').read_text(),wait_until='load');page.wait_for_function("document.querySelector('#identity').textContent.length>0",timeout=10000);return page
            page=connect();identity=page.locator('#identity').inner_text();page.locator('[data-body=desktop]').click();page.wait_for_function("document.querySelector('[data-body=desktop]').classList.contains('active')")
            page.locator('#command').fill('say persistent hello');page.locator('#commandform button[data-control]').click();page.wait_for_function("document.querySelector('#message').textContent.includes('persistent hello')")
            assert len(submitted)==2 and submitted[0] and submitted[0]==submitted[1],submitted;assert len(json.load(urlopen(url+'/api/state'))['goals'])==1;before=float(page.locator('#time').inner_text());page.close();sleep(1);page=connect();assert page.locator('#identity').inner_text()==identity;assert float(page.locator('#time').inner_text())>before;assert 'persistent hello' in page.locator('#message').inner_text();assert not errors,errors;browser.close();print('PASS: real Node HTTP service via test-only Chromium fetch bridge; first response deliberately lost AFTER commit, retry with identical request ID, one goal, identity and receipt after browser reconnect; no JS errors. Native browser navigation/network not validated.')
    finally:
        proc.terminate();proc.communicate(timeout=10)
