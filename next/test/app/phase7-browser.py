from playwright.sync_api import sync_playwright
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from threading import Thread
import os, json
from pathlib import Path
os.chdir(Path(__file__).resolve().parents[3])
class Quiet(SimpleHTTPRequestHandler):
 def log_message(self,*args): pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Quiet)
Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_port}/next/'
with sync_playwright() as p:
 b=p.chromium.launch(headless=True, **({'executable_path':os.environ['CHROMIUM_PATH']} if os.environ.get('CHROMIUM_PATH') else {}))
 page=b.new_page(viewport={'width':390,'height':844}); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto(url+'#/you',wait_until='domcontentloaded')
 page.wait_for_function('window.L27_TEST?.ready()')
 def click(s): page.locator(s).first.click()
 def go(route): page.evaluate('(r)=>location.hash=r',route);page.wait_for_timeout(200)
 def data(): return page.evaluate('window.L27_TEST.data()')
 def save(): click('button[form=p7-form]');page.wait_for_timeout(200)
 def check(name,fn):
  try: fn(); print('PASS',name,flush=True)
  except Exception as e: print('FAIL',name,str(e),flush=True);raise
 def explore():
  click('a[href="#/you/explore"]');page.wait_for_selector('h1:has-text("Career exploration")')
  assert page.locator('main .card').count()==7
 check('six fields and schedule accessible',explore)
 def schedule():
  click('[data-act=prep-start]');page.locator('#p7-form [name=start]').fill('2027-01-03');save()
  assert data()['careerPrep']['settings']['start']=='2027-01-03'
  click('a[href="#/you/field/erp"]')
  page.wait_for_selector('[data-act=prep-toggle]')
 check('optional schedule saved',schedule)
 def toggle():
  click('[data-act=prep-toggle][data-i="0"]');page.wait_for_timeout(200)
  assert data()['careerPrep']['erp']['done0']
  click('[data-act=prep-toggle][data-i="0"]');page.wait_for_timeout(200)
  assert not data()['careerPrep']['erp']['done0']
 check('manual completion reversible',toggle)
 def task():
  click('[data-act=prep-add-task][data-i="1"]');save();assert 'career-prep-erp-1' in data()['tasks']
  assert page.locator('[data-act=prep-add-task][data-i="1"]').count()==0
  go('#/plan/today');page.wait_for_selector('[data-act=tick][data-id="career-prep-erp-1"]')
  click('[data-act=tick][data-id="career-prep-erp-1"]');page.wait_for_timeout(200)
  go('#/you/field/erp')
  assert data()['tasks']['career-prep-erp-1']['done']
  assert '1 of 5' in page.locator('main').inner_text()
 check('task links to Plan and completion follows',task)
 def evalf():
  click('[data-act=prep-evaluate]');page.locator('#p7-form [name=rating]').fill('4')
  page.locator('#p7-form [name=fit]').fill('3');page.locator('#p7-form [name=evidence]').fill('Fictional research notes');save()
  go('#/you/compare');assert 'Fictional research notes' in page.locator('main').inner_text()
  click('[data-act=prep-choose]');page.locator('#p7-form [name=field]').select_option('Supply chain & planning');save()
  assert data()['careerPrep']['settings']['selected']=='supply'
 check('ratings, notes and field decision',evalf)
 def learn():
  go('#/you/tracker');click('[data-act=career-edit][data-kind=learning]:not([data-id])')
  page.locator('#p7-form [name=name]').fill('Demo learning');page.locator('#p7-form [name=progress]').fill('100');save()
  x=next(x for x in data()['learning'] if x['name']=='Demo learning')
  assert x['status']=='done' and x['progress']==1
  click('[data-act=career-edit][data-kind=application]:not([data-id])')
  page.locator('#p7-form [name=name]').fill('Demo analyst');page.locator('#p7-form [name=company]').fill('Sample company');save()
  assert any(x['name']=='Demo analyst' for x in data()['careerItems'])
  click('[data-act=career-check][data-i="0"]');page.wait_for_timeout(200);assert data()['careerPrep']['checklist']['done0']
 check('learning, job tracking and CV checklist',learn)
 def timeline():
  go('#/you/timeline');click('[data-act=career-edit][data-kind=timeline]:not([data-id])')
  page.locator('#p7-form [name=name]').fill('Demo milestone');save()
  x=next(x for x in data()['timeline'] if x['title']=='Demo milestone')
  click('[data-act=timeline-toggle][data-id="'+x['id']+'"]');page.wait_for_timeout(200)
  assert next(y for y in data()['timeline'] if y['id']==x['id'])['done']
 check('timeline create and mark',timeline)
 def reports():
  go('#/you/weekly');assert 'This period vs comparable days' in page.locator('main').inner_text()
  go('#/you/monthly');assert 'Monthly money receipt' in page.locator('main').inner_text()
  with page.expect_download() as event: click('[data-act=report-download]')
  value=json.load(open(event.value.path()));assert 'current' in value and 'money' in value
 check('weekly/monthly reports and local report export',reports)
 def reload():
  page.evaluate('window.L27_TEST.settle()');page.reload();page.wait_for_function('window.L27_TEST?.ready()');assert data()['careerPrep']['settings']['selected']=='supply'
 check('saves survive reopen',reload)
 def money():
  go('#/money');assert 'Pay now' in page.locator('main').inner_text() or page.locator('[data-act=unpay]').count()
  click('[data-act=money-in]');page.locator('#mi [name=a]').fill('12.35');page.locator('#mi [name=n]').fill('Demo refund');page.locator('#mi [name=kind]').select_option('refund');click('button[form=mi]');page.wait_for_timeout(200)
  assert any(x.get('kind')=='refund' and x['a']==12.35 for d in data()['days'].values() for x in d.get('incomes',[]))
 check('money payment wording and typed refund',money)
 print('JS ERRORS',errors,flush=True);assert not errors
 # Existing layout check across all routes. Separate browser context avoids existing test data.
 other=b.new_page(viewport={'width':1600,'height':900});other.goto(url+'test.html');other.wait_for_timeout(1700);other.locator('#all').click();other.wait_for_function('window.RESULT !== undefined',timeout=60000);print('LAYOUT',other.evaluate('window.RESULT'),flush=True)
 page.close();other.close();b.close()
