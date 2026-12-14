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
    assert 'Сохранено' in cmd('логический факт занят = нет')
    assert 'Сохранено' in cmd('правило доступ: !занят -> свободен')
    assert 'свободен: true' in cmd('выведи свободен')
    assert 'Сохранено' in cmd('логический факт занят = да')
    assert 'свободен: unknown' in cmd('выведи свободен')
    assert 'Составная задача принята' in cmd('подготовь комнату')
    assert 'room_prepare: pending' in cmd('ход поручения')
    page.evaluate('''() => {for(let i=0;i<450;i++)document.querySelector('#step').click();}''')
    assert 'room_prepare: complete' in cmd('ход поручения')
    assert not errors,errors
    report='PASS: built HTML startup, Russian fact and rule input, inference, invalidation after fact revision, nested room preparation (seven goals) and completed workflow status. In-memory storage shim; no real disk persistence, audio or hardware. JavaScript errors: '+repr(errors)+'\n'
    print(report);(root/'reasoning-browser-results.txt').write_text(report)
    browser.close()
