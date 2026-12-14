"""Test the built UI against a real Node HTTP host with a mock model/audio.
Test-only fetch bridge because native loopback Chromium navigation was blocked.
No real model, microphone, or audible output is tested.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import Popen, PIPE
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from time import sleep
from socket import socket
from playwright.sync_api import sync_playwright
import os, json
root=Path(__file__).resolve().parents[1]
requests=[]
class Model(BaseHTTPRequestHandler):
    def do_POST(self):
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        incoming=json.loads(data['messages'][1]['content']);requests.append(incoming)
        result={'kind':'clarify','text':'Do you want me to greet you?'} if incoming['input']=='greeting please' else {'kind':'workflow','nodes':[{'id':'inspect','step':{'type':'inspect'},'after':[]},{'id':'report','step':{'type':'say','text':'Hello from test'},'after':['inspect']}]}
        body=json.dumps({'choices':[{'message':{'content':json.dumps(result)}}]}).encode()
        self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
    def log_message(self,*args): pass
model=ThreadingHTTPServer(('127.0.0.1',0),Model);Thread(target=model.serve_forever,daemon=True).start()
with socket() as s:
    s.bind(('127.0.0.1',0));port=s.getsockname()[1]
url=f'http://127.0.0.1:{port}'
with TemporaryDirectory() as directory:
    proc=Popen(['node','server/runtime-server.mjs','--dir',directory,'--port',str(port),'--no-autonomy'],cwd=root,stdout=PIPE,stderr=PIPE,env={**os.environ,'ONE_MODEL_URL':f'http://127.0.0.1:{model.server_port}/v1/chat/completions','ONE_MODEL':'test-double'})
    try:
        for _ in range(50):
            try: urlopen(url+'/api/state',timeout=1).close();break
            except OSError: sleep(.1)
        def fetch_bridge(path,method,body):
            assert path in ['/api/state','/api/control']
            req=Request(url+path,data=body.encode() if body is not None else None,method=method,headers={'Origin':url,'Content-Type':'application/json','X-One-Request':'control'})
            try:
                with urlopen(req,timeout=5) as r:return {'status':r.status,'body':r.read().decode()}
            except HTTPError as e:return {'status':e.code,'body':e.read().decode()}
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox','--disable-dev-shm-usage']);errors=[]
            page=browser.new_page(viewport={'width':1000,'height':900});page.on('pageerror',lambda e:errors.append(str(e)));page.expose_function('testFetchBridge',fetch_bridge)
            page.evaluate('''() => {window.fetch=async(path,opts={})=>{const r=await testFetchBridge(path,opts.method??'GET',opts.body??null);return new Response(r.body,{status:r.status});};window.testSpoken=[];Object.defineProperty(window,'speechSynthesis',{value:{getVoices:()=>[{lang:'en-US',localService:true}],speak:u=>testSpoken.push(u.text),cancel:()=>{}},configurable:true});window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;}};window.SpeechRecognition=class{start(){setTimeout(()=>{this.onresult({results:[Object.assign([{transcript:'greeting please'}],{isFinal:true})]});this.onend();},20);}stop(){this.onend();}abort(){this.onend();}};}''')
            page.set_content((root/'live.html').read_text(),wait_until='load');page.wait_for_function("document.querySelector('#identity').textContent.length>0");page.locator('[data-body=desktop]').click();page.wait_for_function("document.querySelector('[data-body=desktop]').classList.contains('active')");page.locator('#contextual').check();page.locator('#speakoutput').check();page.locator('#dictate').click();page.wait_for_function("document.querySelector('#command').value==='greeting please'");assert not requests
            assert json.load(urlopen(url+'/api/state'))['goals']==[]
            page.locator('#model').click();page.wait_for_function("document.querySelector('#reply').textContent.includes('Do you want')");page.locator('#command').fill('yes');page.locator('#model').click();page.wait_for_function("!document.querySelector('#proposal').hidden");assert requests[1]['history'][1]['text']=='Do you want me to greet you?';assert 'after ALL: inspect' in page.locator('#preview').inner_text();assert json.load(urlopen(url+'/api/state'))['goals']==[]
            page.locator('#confirm').click();page.wait_for_function("document.querySelector('#message').textContent.includes('Hello from test')");page.wait_for_function("testSpoken.length===2");page.wait_for_timeout(900);assert page.evaluate('testSpoken')==['Do you want me to greet you?','Hello from test'];page.locator('#clearcontext').click();page.wait_for_function("document.querySelector('#contextstatus').textContent.startsWith('0/4')");assert not errors,errors;browser.close();print('PASS: real HTTP runtime, mock model workflow with prerequisite, reviewed mock dictation, explicit approval, mock local dialogue and task speech playback, no duplicate playback, context reset, no JS errors. Real microphone, audible speech and model inference NOT tested.')
    finally:
        proc.terminate();proc.communicate(timeout=10);model.shutdown();model.server_close()
