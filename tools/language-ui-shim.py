"""UI-only harness for environments blocking loopback navigation. Does not test real browser networking."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1280,'height':900}); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body></body></html>')
    page.evaluate('''() => {const m=new Map();Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}});window.fetch=async()=>new Response(JSON.stringify({kind:'plan',steps:[{type:'say',text:'Mock confirmed greeting'}]}),{status:200});}''')
    html=(root/'index.html').read_text();guard="const modelAvailable=location.protocol==='http:'&&location.hostname==='127.0.0.1';";assert guard in html
    page.set_content(html.replace(guard,'const modelAvailable=true;'),wait_until='load')
    page.wait_for_function("document.querySelector('#run')?.textContent==='Pause'");page.locator('#run').click();page.locator('#autonomy').uncheck();page.locator('#inspector').click()
    before=page.locator('#goals .item').count();page.locator('#command').fill('Could you say hello?');page.locator('#modelinterpret').click();page.locator('#modelproposal').wait_for(state='visible')
    assert 'Mock confirmed greeting' in page.locator('#modelpreview').inner_text();assert page.locator('#goals .item').count()==before
    page.locator('#modeldiscard').click();assert page.locator('#modelproposal').is_hidden();assert page.locator('#goals .item').count()==before
    page.locator('#modelinterpret').click();page.locator('#modelproposal').wait_for(state='visible');page.locator('#modelconfirm').click();assert page.locator('#goals .item').count()==before+1
    assert 'Confirmed goals:' in page.locator('#userfeedback').inner_text()
    page.locator('#command').fill('Say goodbye');page.locator('#modelinterpret').click();page.locator('#modelproposal').wait_for(state='visible');page.locator('#command').fill('different request');assert page.locator('#modelproposal').is_hidden()
    assert not errors,errors;browser.close()
print('PASS: injected HTML, mock fetch and availability guard override in test only. Preview has no side effects; discard, confirm and editing invalidation work. No JS errors. Browser network, real model and persistent storage not tested.')
