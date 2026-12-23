/* 画面の点検（その2）：記録の入力、今のアプリとの記録の共有、書き出しと読み込み、印刷、オフラインでの表示を調べる */
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const OUT = process.argv[2] || require('path').join(require('os').tmpdir(), 'hd-uicheck'); require('fs').mkdirSync(OUT, { recursive: true });
const ROOT = (process.env.HD_ORIGIN || 'http://127.0.0.1:8770') + '/', BASE = ROOT + 'plus/index.html';
const errs = []; let bad = 0;
const check = (name, cond, detail) => { if (!cond) { bad++; console.log('NG   ' + name + (detail !== undefined ? ' :: ' + detail : '')); } };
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
  check('記録が保存される', day.pain.pm === 2 && day.impact === 1 && day.meds.length === 1 && day.meds[0].name === 'トリプタン' && day.meds[0].effect === 'good');
  await p.click('[data-action="nav"][data-view="advice"]');
  await p.waitForSelector('.adv');
  const toggle = await p.locator('[data-action="advice-all"]').count();
  console.log('A advice (1 day): cards =', (await p.locator('.adv h3 span:last-child').allInnerTexts()).join(' / '), '| review toggle visible (should be 0):', toggle);
  check('見本でないときは、確認用のボタンが出ない', toggle === 0, toggle);
  console.log('A med table:', (await p.locator('.medrows li .top').allInnerTexts()).join(' | ').replace(/\n/g, ' '));
  // 今のアプリ（直下）から同じ記録が見えること＝同じ保存場所を使っている
  await p.goto(ROOT + 'index.html#record', { waitUntil: 'networkidle' });
  const pressed = await p.getAttribute('[data-action="pain"][data-slot="pm"][data-value="2"]', 'aria-pressed');
  console.log('A root app sees the same record: pm=2 pressed =', pressed);
  check('いまのアプリから、同じ記録が見える', pressed === 'true', pressed);
  // 今のアプリで保存し直しても、記録がこわれないこと
  await p.click('[data-action="mens"]');
  await p.goto(BASE + '#advice', { waitUntil: 'networkidle' });
  st = await p.evaluate(() => JSON.parse(localStorage.getItem('ftz-headache-diary-v1')));
  console.log('A after root edit: days', Object.keys(st.days).length, 'mens', Object.values(st.days)[0].menstruation, 'meds', Object.values(st.days)[0].meds.length);
  check('いまのアプリで保存し直しても、記録がこわれない', Object.keys(st.days).length === 1 && Object.values(st.days)[0].menstruation === true && Object.values(st.days)[0].meds.length === 1);
  // 書き出し→全消去→読み込み
  await p.goto(BASE + '#settings', { waitUntil: 'networkidle' });
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-action="export-file"]')]); const f = OUT + '/plus-export.json'; await dl.saveAs(f);
  await p.click('[data-action="delete-all"]'); await p.waitForTimeout(650); await p.click('.modal .btn.danger');
  await p.setInputFiles('input[type=file]', f); await p.waitForSelector('.modal'); await p.waitForTimeout(650); await p.click('.modal .btn.primary');
  st = await p.evaluate(() => JSON.parse(localStorage.getItem('ftz-headache-diary-v1')));
  console.log('A export/import roundtrip: file', dl.suggestedFilename(), '| days', Object.keys(st.days).length);
  check('書き出して、消して、読み込むと、記録が戻る', Object.keys(st.days).length === 1, Object.keys(st.days).length);
  // 見本の切り替え
  await p.goto(BASE + '?demo#advice', { waitUntil: 'networkidle' });
  await p.selectOption('select[data-change="demo-pick"]', 'triptan-10'); await p.waitForURL(/demo=triptan-10/); await p.waitForSelector('.adv');
  const demoCards = await p.locator('.adv h3 span:last-child').allInnerTexts();
  console.log('A demo pick -> url', p.url().replace(ROOT, ''), '| cards:', demoCards.join(' / '));
  check('見本を切り替えると、アドバイスが出る', /demo=triptan-10/.test(p.url()) && demoCards.length > 0, demoCards.length);
  const stDemo = await p.evaluate(() => localStorage.getItem('ftz-headache-diary-v1'));
  const untouched = !!(JSON.parse(stDemo).days && Object.keys(JSON.parse(stDemo).days).length === 1);
  console.log('A demo did not touch storage:', untouched);
  check('見本は、保存してある記録を変えない', untouched);
  await p.click('[data-action="advice-all"]'); const allCards = await p.locator('.adv').count(); console.log('A review mode cards:', allCards);
  check('確認用の表示で、カードが出る', allCards > 0, allCards);
  await c.close();
  // ---- B) 印刷（写しの医師に見せる画面）
  const c3 = await b.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo' }); const q = await c3.newPage(); hook(q);
  await q.goto(BASE + '?demo#doctor', { waitUntil: 'networkidle' }); await q.emulateMedia({ media: 'print' });
  await q.pdf({ path: OUT + '/plus-print.pdf', format: 'A4', printBackground: true, preferCSSPageSize: true });
  let pages = '（pdfinfo がないので、数えていません）'; try { pages = execSync(`pdfinfo "${OUT}/plus-print.pdf" | grep Pages`).toString().replace(/\D+/g, ''); } catch (e) {}
  console.log('B print pages:', pages, '| print title:', await q.evaluate(() => document.querySelector('#print-sheet .ph .t').textContent));
  check('印刷は1ページ', !/^\d+$/.test(pages) || pages === '1', pages);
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
  check('オフライン用のしくみが、いまのアプリと下書き版の両方で動く', sw.scopes.includes('/') && sw.scopes.includes('/plus/') && /\/plus\/sw\.js$/.test(sw.controller || '') && Object.keys(sw.caches).length === 2 && Object.values(sw.caches).every(n => n > 0), JSON.stringify(sw));
  await c4.setOffline(true);
  await s.reload({ waitUntil: 'load' }).catch(e => console.log('offline reload failed', e.message));
  const offTitle = await s.title(), offImgs = await s.evaluate(() => [...document.images].map(i => i.getAttribute('src') + ':' + (i.naturalWidth > 0)).join(','));
  console.log('C offline /plus/: title', offTitle, '| images', offImgs);
  check('オフラインで、下書き版が絵も含めて開く', !!offTitle && offImgs.length > 0 && !/:false/.test(offImgs), offImgs);
  await s.goto(ROOT + 'index.html', { waitUntil: 'load' }).catch(e => console.log('offline root failed', e.message));
  const offRoot = await s.title(); console.log('C offline root: title', offRoot);
  check('オフラインで、いまのアプリが開く', !!offRoot && offRoot !== offTitle, offRoot);
  await c4.close();
  console.log('ERRORS:', errs.length ? [...new Set(errs)] : 'none');
  console.log(bad || errs.length ? 'NG ' + (bad + errs.length) + '件' : 'すべてOK');
  await b.close();
  process.exit(bad || errs.length ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
