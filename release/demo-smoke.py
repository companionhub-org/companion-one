from playwright.sync_api import sync_playwright
import json,os
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),headless=True,args=['--no-sandbox'])
 page=b.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://127.0.0.1:8791/');page.wait_for_function("document.querySelector('#identity').textContent.includes('Stable ID:')")
 identity=page.locator('#identity').inner_text().split(' · ')[0]
 def click(label):
  with page.expect_response(lambda r:r.url.endswith('/action')) as info: page.get_by_role('button',name=label,exact=True).click()
  r=info.value;assert r.ok,r.text();page.wait_for_function("!document.querySelector('button').disabled");return r.json()
 s=click('Run 12 cycles');assert s['goals'][0]['status']=='complete' and s['goals'][1]['status']=='blocked',s['goals']
 page.locator('#body').select_option('terminal');s=click('Switch body');assert s['profile']=='terminal';s=click('Run 12 cycles');assert s['goals'][1]['status']=='complete';click('Remember a fact');s=click('Restore from disk');assert page.locator('#identity').inner_text().split(' · ')[0]==identity;assert len(s['memory'])==2;assert s['metrics'] is None
 page.locator('#consent').check();page.wait_for_function("!document.querySelector('button').disabled");s=click('Run 12 cycles');assert s['metrics']['scenarioRuns']==1;assert not errors,errors
 page.screenshot(path='reports/release/demo-browser.png',full_page=True);print(json.dumps({'result':'PASS','browser':'Chromium','completed':len([g for g in s['goals'] if g['status']=='complete']),'identityPreserved':True,'memoryPreserved':True,'optInCounter':s['metrics']['scenarioRuns'],'pageErrors':errors}));b.close()
