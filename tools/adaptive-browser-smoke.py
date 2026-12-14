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
    assert 'включено' in cmd('привычки вкл')
    for _ in range(4):
        assert 'Принято' in cmd('осмотрись')
        page.evaluate("() => {for(let i=0;i<80;i++)document.querySelector('#step').click();}")
    assert '20 сек' in cmd('привычки')
    assert 'подтверждено' in cmd('привычка принять осмотр')
    assert 'осмотр' in cmd('режимы')
    assert 'on' in cmd('перенос опыта вкл')
    page.locator('#save').click();page.locator('#load').click()
    assert 'transfer on' in cmd('learning')
    assert 'осмотр' in cmd('режимы')
    assert not errors,errors
    report='PASS: built HTML, habit opt-in, four manual inspections, 20s proposal, explicit acceptance, transfer toggle, checkpoint recovery. In-memory storage shim; no disk persistence, physical devices or audio validation. JavaScript errors: '+repr(errors)+'\n'
    print(report);(root/'adaptive-browser-results.txt').write_text(report)
    browser.close()
