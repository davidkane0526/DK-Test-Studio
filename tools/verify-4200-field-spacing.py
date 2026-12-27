#!/usr/bin/env python3
"""Offline regression on the actual staged DKTS workbench. Requires Python Playwright.
Usage: python tools/verify-4200-field-spacing.py STAGED_RENDERER [--chromium PATH] [--pixel]
No instrument, external network or saved user profile. No synthetic Field markup.
"""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright

PAGE = '#dktsKeithley4200Page'
ORIGIN = 'http://127.0.0.1:4200'
FIELDS = r"""root => {
  const out = {inline: [], stack: []};
  for (const field of document.querySelectorAll(root+' .dkds-field')) {
    const label = field.querySelector(':scope > .dkds-field-label-row');
    const control = field.querySelector(':scope > .dkds-field-control');
    if (!label || !control) continue;
    const a = label.getBoundingClientRect(), b = control.getBoundingClientRect();
    if (!a.width || !a.height || !b.width || !b.height) continue;
    const s = getComputedStyle(field), margin = parseFloat(getComputedStyle(label).marginBottom);
    if (field.matches('[data-dkds-field-shell-layout~="inline-label"]')) {
      const actual = Math.abs((a.top + a.height / 2) - (b.top + b.height / 2));
      const linked = label.querySelector('label')?.htmlFor === control.id && !!control.id;
      out.inline.push({label:label.textContent.trim(), centerError:actual, margin, linked});
    } else if (field.closest('.dkts-dc-strategy-fields')) {
      out.stack.push({actual:b.top - a.bottom, expected:parseFloat(s.rowGap) + margin, margin});
    }
  }
  return out;
}"""

def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument('stage',type=Path)
    cli.add_argument('--chromium')
    cli.add_argument('--pixel',action='store_true',help='Select the installed Pixel theme in Plugin Manager first.')
    opt=cli.parse_args()
    stage=opt.stage.resolve()
    if not (stage/'src/generated/plugin-index.js').is_file():
        raise ValueError('Expected generated DKTS renderer root')
    with sync_playwright() as w:
        browser=w.chromium.launch(executable_path=opt.chromium)
        try:
            ctx=browser.new_context(viewport={'width':1280,'height':800},locale='zh-CN',service_workers='block')
            denied=[]; errors=[]
            def fulfill(route):
                u=urlsplit(route.request.url)
                if u.scheme=='http' and u.netloc=='127.0.0.1:4200' and route.request.method=='GET':
                    f=stage/unquote(u.path).lstrip('/')
                    if f.resolve().is_relative_to(stage) and f.is_file():
                        return route.fulfill(path=f)
                denied.append(u.path); return route.abort()
            ctx.route('**/*',fulfill)
            ctx.route_web_socket('**/*',lambda ws:(denied.append('WebSocket'),ws.close()))
            p=ctx.new_page()
            p.on('pageerror',lambda exc:errors.append(str(exc)))
            p.goto(ORIGIN+'/src/index.html',wait_until='domcontentloaded')
            p.locator(PAGE+' button[data-dkts-page-item]').first.wait_for()
            if opt.pixel:
                p.locator('#manageMenuBtn').click()
                p.locator('#pluginManagerBtn').click()
                p.locator('#pluginManagerTypeFilter').select_option('theme')
                p.locator('.plugin-manager-card[data-plugin-id="com.dkds.theme.pixel"] .plugin-theme-activate-btn').click()
                p.wait_for_function("DKDSTheme.listProfiles().some(p=>p.id===DKDSTheme.profile()&&p.owner==='com.dkds.theme.pixel')")
                p.locator('#pluginManagerPage .analysis-page-close').click()
            p.locator(PAGE+' button[data-dkts-page-item]').first.dblclick()
            p.locator(PAGE+' [role=tab]').filter(has_text=re.compile(r'策略|Strategy',re.I)).first.click()
            p.locator(PAGE+' .dkts-dc-strategy-fields').wait_for()
            version=p.evaluate("DKDSPlugins.manager.list().find(x=>x.id==='com.dkts.keithley-4200').version")
            for width,height in [(1280,800),(860,640),(390,780)]:
                p.set_viewport_size({'width':width,'height':height})
                for density in ['compact','default','spacious']:
                    p.evaluate("""async d=>{document.documentElement.dataset.dkdsInterfaceDensity=d;
                      await document.fonts.ready; await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));}""",density)
                    m=p.evaluate(FIELDS,PAGE); inline=m['inline']; stack=m['stack']
                    assert len(inline)>=4 and len(stack)>=4, (width,density,m)
                    assert all(z['margin']==0 and z['centerError']<.5 and z['linked'] for z in inline),(width,density,inline)
                    assert all(z['margin']==3 and abs(z['actual']-z['expected'])<.5 for z in stack),(width,density,stack)
                    print(json.dumps({'version':version,'width':width,'density':density,'inline':len(inline),
                                      'maxCenterError':max(z['centerError'] for z in inline),
                                      'stackGaps':[z['actual'] for z in stack]},ensure_ascii=False),flush=True)
            assert not denied and not errors,(denied,errors)
        finally:
            browser.close()

if __name__=='__main__':
    main()
