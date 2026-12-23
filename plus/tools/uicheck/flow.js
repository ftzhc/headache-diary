/* 画面の点検（その2）：記録の入力、今のアプリとの記録の共有、書き出しと読み込み、印刷、オフラインでの表示を調べる */
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const OUT = process.argv[2] || require('path').join(require('os').tmpdir(), 'hd-uicheck'); require('fs').mkdirSync(OUT, { recursive: true });
const ROOT = (process.env.HD_ORIGIN || 'http://127.0.0.1:8770') + '/', BASE = ROOT + 'plus/index.html';
const errs = [];
const hook = p => { p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); }); p.on('requestfailed', r => errs.push('failed ' + r.url())); };
(async () => {
  const b = await chromium.launch();
  // ---- A) 写しでも、記録の基本操作がそのまま動くこと
  const c = await b.newContext({ ...devices['iPhone 12'], locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }); const p = await c.newPage(); hook(p);
  await p.goto(BASE, { waitUntil: 'networkidle' });
  await p.click('[data-action="pain"][data-slot="pm"][data-value="2"]');
  await p.click('[data-action="impact"][data-value="1"]');
  await p.click('[data-action="med-add"][data-name="トリプタン"]');
  await p.click('[data-action="med-effect"][data-effect="good"]');
  let st = await p.evaluate(() => JSON.parse(localStorage.getItem('ftz-headache-diary-v1')));
  const day = Object.values(st.days)[0];
  console.log('A record saved:', JSON.stringify({ pain: day.pain, impact: day.impact, meds: day.meds.map(m => m.name + ':' + m.effect) }));
  await p.click('[data-action="nav"][data-view="advice"]');
  await p.waitForSelector('.adv');
  console.log('A advice (1 day): cards =', (await p.locator('.adv h3 span:last-child').allInnerTexts()).join(' / '), '| review toggle visible (should be 0):', await p.locator('[data-action="advice-all"]').count());
  console.log('A med table:', (await p.locator('.medrows li .top').allInnerTexts()).join(' | ').replace(/\n/g, ' '));
  // 今のアプリ（直下）から同じ記録が見えること＝同じ保存場所を使っている
  await p.goto(ROOT + 'index.html#record', { waitUntil: 'networkidle' });
  console.log('A root app sees the same record: pm=2 pressed =', await p.getAttribute('[data-action="pain"][data-slot="pm"][data-value="2"]', 'aria-pressed'));
  // 今のアプリで保存し直しても、記録がこわれないこと
  await p.click('[data-action="mens"]');
  await p.goto(BASE + '#advice', { waitUntil: 'networkidle' });
  st = await p.evaluate(() => JSON.parse(localStorage.getItem('ftz-headache-diary-v1')));
  console.log('A after root edit: days', Object.keys(st.days).length, 'mens', Object.values(st.days)[0].menstruation, 'meds', Object.values(st.days)[0].meds.length);
  // 書き出し→全消去→読み込み
  await p.goto(BASE + '#settings', { waitUntil: 'networkidle' });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-action="export-file"]')]); const f = OUT + '/plus-export.json'; await dl.saveAs(f);
  await p.click('[data-action="delete-all"]'); await p.waitForTimeout(650); await p.click('.modal .btn.danger');
  await p.setInputFiles('input[type=file]', f); await p.waitForSelector('.modal'); await p.waitForTimeout(650); await p.click('.modal .btn.primary');
  st = await p.evaluate(() => JSON.parse(localStorage.getItem('ftz-headache-diary-v1')));
  console.log('A export/import roundtrip: file', dl.suggestedFilename(), '| days', Object.keys(st.days).length);
  // 見本の切り替え
  await p.goto(BASE + '?demo#advice', { waitUntil: 'networkidle' });
  await p.selectOption('select[data-change="demo-pick"]', 'triptan-10'); await p.waitForURL(/demo=triptan-10/); await p.waitForSelector('.adv');
  console.log('A demo pick -> url', p.url().replace(ROOT, ''), '| cards:', (await p.locator('.adv h3 span:last-child').allInnerTexts()).join(' / '));
  const stDemo = await p.evaluate(() => localStorage.getItem('ftz-headache-diary-v1'));
  console.log('A demo did not touch storage:', JSON.parse(stDemo).days && Object.keys(JSON.parse(stDemo).days).length === 1);
  await p.click('[data-action="advice-all"]'); console.log('A review mode cards:', await p.locator('.adv').count());
  await c.close();
  // ---- B) 印刷（写しの医師に見せる画面）
  const c3 = await b.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }); const q = await c3.newPage(); hook(q);
  await q.goto(BASE + '?demo#doctor', { waitUntil: 'networkidle' }); await q.emulateMedia({ media: 'print' });
  await q.pdf({ path: OUT + '/plus-print.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
  let pages = '（pdfinfo がないので、数えていません）'; try { pages = execSync(`pdfinfo "${OUT}/plus-print.pdf" | grep Pages`).toString().replace(/\D+/g, ''); } catch (e) {}
  console.log('B print pages:', pages, '| print title:', await q.evaluate(() => document.querySelector('#print-sheet .ph .t').textContent));
  await c3.close();
  // ---- C) Service Worker：今のアプリと写しが、同じ場所で一緒に動くこと
  const c4 = await b.newContext(); const s = await c4.newPage(); hook(s);
  await s.goto(ROOT + 'index.html', { waitUntil: 'load' });
  await s.evaluate(async () => { await navigator.serviceWorker.ready; await new Promise(z => setTimeout(z, 600)); });
  await s.goto(BASE, { waitUntil: 'load' });
  await s.evaluate(async () => { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.active ? 0 : new Promise(z => setTimeout(z, 800)))); await new Promise(z => setTimeout(z, 1200)); });
  await s.reload({ waitUntil: 'load' });
  const sw = await s.evaluate(async () => { const regs = await navigator.serviceWorker.getRegistrations(); const keys = await caches.keys(); const out = {}; for (const k of keys) { const cc = await caches.open(k); out[k] = (await cc.keys()).length; } return { scopes: regs.map(r => r.scope.replace(location.origin, '')), controller: navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL.replace(location.origin, ''), caches: out }; });
  console.log('C SW:', JSON.stringify(sw));
  await c4.setOffline(true);
  await s.reload({ waitUntil: 'load' }).catch(e => console.log('offline reload failed', e.message));
  console.log('C offline /plus/: title', await s.title(), '| images', await s.evaluate(() => [...document.images].map(i => i.getAttribute('src') + ':' + (i.naturalWidth > 0)).join(',')));
  await s.goto(ROOT + 'index.html', { waitUntil: 'load' }).catch(e => console.log('offline root failed', e.message));
  console.log('C offline root: title', await s.title());
  await c4.close();
  console.log('ERRORS:', errs.length ? [...new Set(errs)] : 'none');
  await b.close();
})().catch(e => { console.error('FAILED', e); process.exit(1); });
