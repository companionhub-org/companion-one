"""Browser test of the local language bridge with a deterministic mock, not a real LLM."""
import subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
script="""import {createLanguageServer} from './server/language-server.mjs';
const s=createLanguageServer({provider:async request=>({kind:'plan',steps:[{type:'say',text:'Mock confirmed greeting'}]})});
s.listen(0,'127.0.0.1',()=>console.log('http://127.0.0.1:'+s.address().port));"""
proc=subprocess.Popen(['node','--input-type=module','-e',script],cwd=root,stdout=subprocess.PIPE,text=True)
try:
    url=proc.stdout.readline().strip()
    assert url.startswith('http://127.0.0.1:'),url
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
        page=browser.new_page(viewport={'width':1280,'height':900}); errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(url,wait_until='load',timeout=15000)
        page.wait_for_function("document.querySelector('#run')?.textContent==='Pause'",timeout=10000)
        page.locator('#run').click();page.locator('#autonomy').uncheck();page.locator('#inspector').click()
        before=page.locator('#goals .item').count()
        page.locator('#command').fill('Could you say hello?');page.locator('#modelinterpret').click();page.locator('#modelproposal').wait_for(state='visible')
        assert 'Mock confirmed greeting' in page.locator('#modelpreview').inner_text()
        assert page.locator('#goals .item').count()==before
        page.locator('#modeldiscard').click();assert page.locator('#modelproposal').is_hidden();assert page.locator('#goals .item').count()==before
        page.locator('#modelinterpret').click();page.locator('#modelproposal').wait_for(state='visible');page.locator('#modelconfirm').click()
        assert page.locator('#goals .item').count()==before+1
        assert 'Confirmed goals:' in page.locator('#userfeedback').inner_text()
        page.locator('#command').fill('Say goodbye');page.locator('#modelinterpret').click();page.locator('#modelproposal').wait_for(state='visible')
        page.locator('#command').fill('different request');assert page.locator('#modelproposal').is_hidden()
        assert not errors,errors
        browser.close()
    print('PASS: actual loopback browser navigation, mock provider request, preview without execution, discard, explicit confirmation, editing invalidates pending proposal. No page errors. Real LLM and microphone not tested.')
finally:
    proc.terminate();proc.wait(timeout=5)
