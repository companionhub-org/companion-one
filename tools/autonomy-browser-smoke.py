"""In-process HTML smoke test with in-memory storage, not a disk-storage test."""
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
    assert 'запланирован' in cmd('режим добавь проверка каждые 10 сек скажи Проверка')
    page.evaluate("() => {for(let i=0;i<50;i++)document.querySelector('#step').click();}")
    assert 'complete 1' in cmd('режимы')
    assert 'Проверка' in page.locator('#message').inner_text()
    page.locator('#save').click()
    assert 'saved' in page.locator('#userfeedback').inner_text().lower()
    page.locator('#load').click()
    assert 'complete 1' in cmd('режимы')
    assert 'пауза' in cmd('режим пауза проверка')
    page.evaluate("() => {for(let i=0;i<50;i++)document.querySelector('#step').click();}")
    assert 'complete 1' in cmd('режимы')
    assert not errors,errors
    report='PASS: built HTML, desktop migration, Russian recurring reminder, actual simulated delivery, checkpoint restore, pause. In-memory storage shim; not disk persistence, audio or hardware. JavaScript errors: '+repr(errors)+'\n'
    print(report);(root/'autonomy-browser-results.txt').write_text(report)
    browser.close()
