/* 画面の点検（その1）：見本のすべての例を、いくつかの画面の幅で開き、はみ出し・小さすぎる文字やボタン・折り返しを調べる。
   2つ目の引数に default か fullwidth を書くと、その字体だけで調べる（fullwidth は、幅の広い字体 IPAGothic で代わりに表示する） */
const { chromium, devices } = require('playwright');
const OUT = process.argv[2] || require('path').join(require('os').tmpdir(), 'hd-uicheck'); require('fs').mkdirSync(OUT, { recursive: true });
const ORIGIN = process.env.HD_ORIGIN || 'http://127.0.0.1:8770', BASE = ORIGIN + '/plus/index.html';
const fontInit = () => { document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = '*{font-family:"IPAGothic"!important}'; document.head.appendChild(s); }); };
const layoutCheck = () => {
  const out = [];
  const lines = el => { const r = document.createRange(); r.selectNodeContents(el); const tops = new Set(); for (const c of r.getClientRects()) if (c.width > 0.5) tops.add(Math.round(c.top)); return tops.size; };
  document.querySelectorAll('.nav button span').forEach(el => { const n = lines(el); if (n > 2) out.push('NAV-3LINES ' + el.textContent); const r = el.getBoundingClientRect(), b = el.parentElement.getBoundingClientRect(); if (r.left < b.left - 0.5 || r.right > b.right + 0.5) out.push('NAV-OVERFLOW ' + el.textContent + ' ' + (r.width - b.width).toFixed(1)); });
  document.querySelectorAll('.adv-tag, .medrows .st, .draft, .badge').forEach(el => { if (el.offsetParent !== null && lines(el) > 1) out.push('WRAP ' + el.className + ':' + el.textContent); });
  if (document.documentElement.scrollWidth > window.innerWidth) out.push('HSCROLL ' + document.documentElement.scrollWidth);
  document.querySelectorAll('#app button, #app select, #app input, #app textarea').forEach(el => { const r = el.getBoundingClientRect(); if (r.width && r.height && r.height < 43.5 && el.type !== 'file') out.push('SMALL ' + (el.className || el.tagName) + ':' + Math.round(r.height) + ':' + el.textContent.trim().slice(0, 8)); if (r.right > window.innerWidth + 0.5) out.push('OFFSCREEN ' + (el.className || el.tagName)); });
  document.querySelectorAll('#view *').forEach(el => { if (!el.children.length && el.textContent.trim() && el.offsetParent !== null) { const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 14) out.push('TINY ' + (el.className || el.tagName) + ':' + fs.toFixed(1)); } });
  const nav = document.querySelector('.nav').getBoundingClientRect(); out.push('navH=' + Math.round(nav.height));
  return [...new Set(out)];
};
let ALL_IDS = null, bad = 0;
/* いまのアプリから引きついだ、わかっている所（カレンダーの日付としるし、幅600未満の「医師に見せる」の小さい注）。これ以外は「NG」にする */
const known = (view, w, t) => /^navH=\d+$/.test(t) || (view === 'month' && /^TINY (d|mark med|mark mens):/.test(t)) || (view === 'doctor' && w < 600 && /^TINY SMALL:/.test(t));
const check = (name, cond, detail) => { if (!cond) { bad++; console.log('NG   ' + name + (detail ? ' :: ' + detail : '')); } };
(async () => {
  const b = await chromium.launch(); const errs = [];
  for (const font of (process.argv[3] ? [process.argv[3]] : ['default', 'fullwidth'])) for (const w of [320, 360, 375, 390, 412, 768, 1280]) {
    const c = await b.newContext({ viewport: { width: w, height: 800 }, deviceScaleFactor: w === 390 ? 2 : 1, isMobile: w < 700, hasTouch: w < 700, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
    if (font !== 'default') await c.addInitScript(fontInit);
    const p = await c.newPage();
    p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); }); p.on('requestfailed', r => errs.push('failed ' + r.url()));
    const res = {};
    if (!ALL_IDS) { await p.goto(BASE + '?demo#advice', { waitUntil: 'networkidle' }); ALL_IDS = await p.evaluate(() => HDExamples.list.map(e => e.id)); }
    const SUB = ['', 'moh-tsuzuku', 'kikinikui', 'seiri', 'kiroku-sukunai', 'gepant-12', 'lasmiditan-10', 'nsaids-12', 'fukusuu-11', 'kusuri-goto', 'kikkake', 'zencho', 'osome', 'gaman', 'donichi'];
    for (const id of ((w === 320 || w === 390) ? [''].concat(ALL_IDS) : SUB)) {
      await p.goto(BASE + '?demo' + (id ? '=' + id : '') + '#advice', { waitUntil: 'networkidle' });
      await p.waitForFunction(() => [...document.images].every(i => i.complete));
      const r = await p.evaluate(layoutCheck); res[id || 'default'] = r.join(' | ');
      if (font === 'fullwidth' && w === 390) await p.screenshot({ path: `${OUT}/adv-${id || 'default'}-390.png`, fullPage: true });
      if (font === 'fullwidth' && w === 320 && id === 'moh-tsuzuku') await p.screenshot({ path: `${OUT}/adv-moh-320.png`, fullPage: true });
      if (font === 'default' && w === 1280 && id === 'kikinikui') await p.screenshot({ path: `${OUT}/adv-kiki-1280.png`, fullPage: true });
    }
    // すべてのカード（確認用）
    await p.click('[data-action="advice-all"]'); const all = await p.evaluate(layoutCheck); res.all = all.join(' | ');
    if (font === 'fullwidth' && w === 390) await p.screenshot({ path: `${OUT}/adv-all-390.png`, fullPage: true });
    // ほかの画面（5つのタブになった影響の確認）
    for (const v of ['record', 'month', 'doctor', 'settings']) { await p.goto(BASE + '?demo#' + v, { waitUntil: 'networkidle' }); res[v] = (await p.evaluate(layoutCheck)).join(' | '); }
    const uniq = [...new Set(Object.values(res))];
    const g = {}; Object.entries(res).forEach(([k, v]) => { (g[v] = g[v] || []).push(k); });
    console.log(`[${font} ${w}]`, uniq.length === 1 ? uniq[0] : Object.entries(g).map(([v, ks]) => (ks.length > 3 ? ks.length + '画面' : ks.join(',')) + ' → ' + v).join(' ／ '));
    const un = {}; Object.entries(res).forEach(([k, v]) => v.split(' | ').filter(t => t && !known(k, w, t)).forEach(t => { (un[t] = un[t] || []).push(k); }));
    Object.entries(un).forEach(([t, ks]) => check(`[${font} ${w}] ${t}`, false, ks.length > 3 ? ks.length + '画面' : ks.join(',')));
    await c.close();
  }
  // 素の状態（記録なし）と、今のアプリ（直下）がそのまま動くこと
  const c2 = await b.newContext({ ...devices['iPhone 12'], locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }); const q = await c2.newPage();
  q.on('pageerror', e => errs.push('pageerror ' + e.message)); q.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); });
  await q.goto(BASE + '#advice', { waitUntil: 'networkidle' });
  const draft = (await q.locator('#draftLabel').count()) ? await q.locator('#draftLabel').innerText() : '（なし）', navPlus = (await q.locator('.nav button').allInnerTexts()).join('/');
  console.log('empty: cards', await q.locator('.adv').count(), '| title:', await q.title(), '| draft:', draft, '| nav:', navPlus);
  check('下書き版のタブに「アドバイス」がある', /アドバイス/.test(navPlus), navPlus);
  await q.screenshot({ path: `${OUT}/adv-empty-390.png`, fullPage: true });
  await q.goto(ORIGIN + '/index.html#record', { waitUntil: 'networkidle' });
  const navRoot = (await q.locator('.nav button').allInnerTexts()).join('/'), rootDraft = await q.locator('#draftLabel').count();
  console.log('root app: title:', await q.title(), '| nav:', navRoot, '| draft label present:', rootDraft);
  check('いまのアプリに「アドバイス」のタブと下書きの印がない', !/アドバイス/.test(navRoot) && rootDraft === 0, navRoot);
  await c2.close();
  console.log('ERRORS:', errs.length ? [...new Set(errs)] : 'none');
  console.log(bad || errs.length ? 'NG ' + (bad + errs.length) + '件' : 'すべてOK');
  await b.close();
  process.exit(bad || errs.length ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
