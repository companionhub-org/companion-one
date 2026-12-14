"""Chromium integration smoke using a storage shim; not disk/audio/hardware validation."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':1280,'height':900});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<html><body></body></html>')
    page.evaluate('''() => {const map=new Map();const set=window.setInterval.bind(window);window.setInterval=(fn,ms,...args)=>ms===5000?0:set(fn,ms,...args);Object.defineProperty(window,'localStorage',{configurable:true,value:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,String(v)),removeItem:k=>map.delete(k)}})}''')
    page.set_content((root/'index.html').read_text(),wait_until='load')
    page.wait_for_function("document.querySelector('#run').textContent==='Pause'",timeout=10000)
    page.locator('#run').click();page.locator('#autonomy').uncheck();page.locator('#inspector').click()
    def cmd(text):
        page.locator('#command').fill(text);page.locator('#commandform button:not([type=button])').click()
        return page.locator('#userfeedback').inner_text()
    page.locator('#bodies button[data-body=desktop]').click()
    page.wait_for_function("document.querySelector('#run').textContent==='Pause'")
    page.locator('#run').click()
    assert 'включено' in cmd('предпочтения вкл')
    for _ in range(4):
        cmd('оценка голос не нравится');cmd('оценка уведомление нравится')
    assert 'notification: 4' in cmd('предпочтения')
    cmd('занят вкл');cmd('общение вкл');cmd('скажи Проверка')
    page.evaluate("() => {for(let i=0;i<12;i++)document.querySelector('#step').click();}")
    assert 'NOTIFY' in page.locator('#message').inner_text(),page.locator('#message').inner_text()
    page.locator('#save').click();page.locator('#load').click()
    assert 'занятость вкл' in cmd('предпочтения')
    assert 'notification: 4' in cmd('предпочтения')
    page.locator('#bodies button[data-body=mobile]').click()
    assert 'notification: 4' in cmd('предпочтения')
    assert 'занятость вкл' in cmd('предпочтения')
    cmd('сбрось предпочтения');assert 'notification: 0' in cmd('предпочтения')
    assert not errors,errors
    report='PASS: preference opt-in, signed feedback, notification dispatch, quiet setting, checkpoint restore, body migration and reset. In-memory storage shim; no disk persistence, physical devices or audio validation. JavaScript errors: '+repr(errors)+'\n'
    print(report);(root/'behavior-browser-results.txt').write_text(report)
    browser.close()
