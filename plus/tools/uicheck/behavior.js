/* 画面の点検（その3）：アドバイス画面の並びと表示、2つの画面を同時に開いたときの動きを調べる。「NG」の行が1つでもあれば、失敗で終わる */
const { chromium, devices } = require('playwright');
const ORIGIN = process.env.HD_ORIGIN || 'http://127.0.0.1:8770', ROOT = ORIGIN + '/', BASE = ROOT + 'plus/index.html';
const KEY = 'ftz-headache-diary-v1';
const errs = []; let bad = 0;
const hook = p => { p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('console ' + m.text()); }); };
const check = (name, cond, detail) => { if (!cond) bad++; console.log((cond ? 'OK   ' : 'NG   ') + name + (detail ? ' :: ' + detail : '')); };
const pad = n => (n < 10 ? '0' : '') + n;
/* 今日（日本時間）から off 日前の日付 */
const dayKey = off => { const d = new Date(Date.now() + 9 * 3600e3 - off * 86400e3); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const mkDay = o => ({ pain: { am: 0, pm: o.p == null ? 0 : o.p, night: 0 }, impact: o.i || 0, meds: (o.m || []).map(n => ({ name: n, time: '13:00', effect: null })), menstruation: false, painType: null, symptoms: [], triggers: [], memo: '' });
const mkData = days => ({ version: 1, settings: { showMenstruation: true, firstUseAt: new Date().toISOString(), lastExportAt: new Date().toISOString(), lastReminderAt: null, hiddenMeds: [] }, meds: [], days });
const seed = async (p, days) => { await p.goto(BASE + '#record', { waitUntil: 'networkidle' }); await p.evaluate(([k, v]) => localStorage.setItem(k, v), [KEY, JSON.stringify(mkData(days))]); await p.goto(BASE + '#settings', { waitUntil: 'networkidle' }); await p.goto(BASE + '#advice', { waitUntil: 'networkidle' }); await p.reload({ waitUntil: 'networkidle' }); };
(async () => {
  const b = await chromium.launch();
  const opt = { ...devices['iPhone 12'], locale: 'ja-JP', timezoneId: 'Asia/Tokyo' };
  // ---- 1) 見本：並び順・冒頭の注意・薬の表の位置
  { const c = await b.newContext(opt); const p = await c.newPage(); hook(p);
    await p.goto(BASE + '?demo#advice', { waitUntil: 'networkidle' });
    const info = await p.evaluate(() => {
      const secs = [...document.querySelectorAll('#view > section.card')].map(s => s.querySelector('h2').childNodes[0].textContent.trim());
      const pri = [...document.querySelectorAll('#view > section.card')][1];
      const levels = [...pri.querySelectorAll('article.adv')].map(a => a.className.replace('adv ', ''));
      const top = document.querySelector('#view .notice.emergency').getBoundingClientRect();
      const nav = document.querySelector('.nav').getBoundingClientRect();
      const goodTags = [...document.querySelectorAll('article.adv.good .adv-tag')].length;
      const lead = document.querySelector('.adv-lead');
      return { secs, levels, topBottom: Math.round(top.bottom), navTop: Math.round(nav.top), goodTags, lead: lead && lead.textContent, doLabels: document.querySelectorAll('.adv-do').length, cards: document.querySelectorAll('article.adv').length, factSpans: document.querySelectorAll('.adv-fact span').length };
    });
    console.log('   sections:', info.secs.join(' → '));
    check('枠の順番（まとめ → まず確認 → 薬の日数 → 記録から → 基本2つ → このアドバイスについて）', info.secs.length === 7 && /まとめ/.test(info.secs[0]) && info.secs[1] === 'まず確認したいこと' && /頭痛薬を飲んだ日数/.test(info.secs[2]) && info.secs[3] === 'あなたの記録から', '');
    const rank = { alert: 0, caution: 1, info: 2, good: 3 }; const lv = info.levels.map(x => rank[x]);
    check('「まず確認したいこと」が重さの順', lv.every((v, i) => i === 0 || lv[i - 1] <= v), info.levels.join(','));
    check('冒頭の赤い注意が、最初の画面に入る', info.topBottom < info.navTop, 'bottom=' + info.topBottom + ' navTop=' + info.navTop);
    check('「よい点」のカードにはしるしを付けない', info.goodTags === 0, '');
    check('共通の説明の前の一文', !!info.lead, info.lead);
    check('「できること」の見出しがカードごとにある', info.doLabels === info.cards && info.cards > 0, info.doLabels + '/' + info.cards);
    await p.click('[data-action="advice-all"]');
    const all = await p.evaluate(() => { const pri = [...document.querySelectorAll('#view > section.card')][1]; return [...pri.querySelectorAll('article.adv:not(.good)')].map(a => a.className.replace('adv ', '')); });
    const lv2 = all.map(x => rank[x]);
    check('確認用の表示も重さの順', lv2.every((v, i) => i === 0 || lv2[i - 1] <= v), all.join(','));
    // 知らない見本の id と、こわれた #
    await p.goto(BASE + '?demo=nai-rei#advice', { waitUntil: 'networkidle' });
    check('知らない見本の id のとき、説明が出る', await p.locator('.demo-unknown').count() === 1, '');
    await p.goto(BASE + '?demo#%', { waitUntil: 'networkidle' });
    check('こわれた # でも画面が出る', await p.locator('.nav button').count() === 5 && (await p.locator('#view').innerText()).length > 50, '');
    await c.close(); }
  // ---- 2) 記録なし／薬の記録なし／前の期間の記録が少ない
  { const c = await b.newContext(opt); const p = await c.newPage(); hook(p);
    await p.goto(BASE + '#advice', { waitUntil: 'networkidle' });
    const bubble = await p.locator('.bubble').first().innerText();
    check('記録が0件のときのコアラのせりふ', /記録がたまると/.test(bubble), bubble);
    check('記録が0件：薬の表は一文だけ', await p.locator('.medrows').count() === 0 && /頭痛薬の記録はありません/.test(await p.locator('#view').innerText()), '');
    const days = {}; for (let k = 0; k < 12; k++) days[dayKey(k)] = mkDay({ p: k < 3 ? 2 : 0 });
    await seed(p, days);
    const txt = await p.locator('#view').innerText();
    check('薬の記録なし：表を出さず一文', await p.locator('.medrows').count() === 0 && /頭痛薬の記録はありません/.test(txt), '');
    check('前の期間の記録が少ないときの一文', /記録が少ないため/.test(txt), '');
    check('記録があるときのコアラのせりふ', /記録をもとに/.test(await p.locator('.bubble').first().innerText()), '');
    await c.close(); }
  // ---- 3) 薬の表：「合わせて」の行、ゲパントの注記、記録した名前
  { const c = await b.newContext(opt); const p = await c.newPage(); hook(p);
    const days = {}; let k = 0;
    for (let j = 0; j < 10; j++) days[dayKey(k++)] = mkDay({ p: 2, m: ['イミグラン'] });
    for (let j = 0; j < 4; j++) days[dayKey(k++)] = mkDay({ p: 2, m: ['ロキソニン'] });
    await seed(p, days);
    let rows = (await p.locator('.medrows li .top').allInnerTexts()).map(s => s.replace(/\s+/g, ' '));
    check('単独で目安以上の種類があるとき、「合わせて」の行は出さない', !rows.some(r => /^複数の種類を合わせて/.test(r)) && rows.some(r => /トリプタン.*目安以上.*10日/.test(r)), rows.join(' | '));
    const card = (await p.locator('article.adv').first().innerText()).replace(/\s+/g, ' ');
    check('カードに記録した名前が出る', /トリプタンを飲んだ日：10日/.test(card) && /記録された名前：イミグラン/.test(card), card.slice(0, 120));
    const days2 = {}; k = 0;
    for (let j = 0; j < 3; j++) days2[dayKey(k++)] = mkDay({ p: 2, m: ['ナルティーク'] });
    for (let j = 0; j < 5; j++) days2[dayKey(k++)] = mkDay({ p: 2, m: ['トリプタン'] });
    for (let j = 0; j < 4; j++) days2[dayKey(k++)] = mkDay({ p: 2, m: ['ロキソニン'] });
    await seed(p, days2);
    rows = (await p.locator('.medrows li').allInnerTexts()).map(s => s.replace(/\s+/g, ' '));
    const multi = rows.find(r => /^複数の種類を合わせて/.test(r)) || '';
    check('「合わせて」の行に、ゲパントを入れていない注記', /目安に近い/.test(multi) && /9日/.test(multi) && /ゲパント（ナルティーク、アクイプタ）やラスミジタン（レイボー）だけを飲んだ日は、合わせた日数に入れていません/.test(multi), multi);
    const card2 = (await p.locator('article.adv').first().innerText()).replace(/\s+/g, ' ');
    check('カードにも同じ注記', /合わせた日数：9日/.test(card2) && /ゲパント（ナルティーク、アクイプタ）やラスミジタン（レイボー）だけを飲んだ日は、合わせた日数に入れていません/.test(card2) && /目安の日数に近い状態です/.test(card2), card2.slice(0, 140));
    const tile = (await p.locator('.stats').first().innerText()).replace(/\s+/g, ' ');
    check('まとめの「頭痛薬を飲んだ日」は12日', /頭痛薬を飲んだ日 12日/.test(tile), tile);
    await c.close(); }
  // ---- 4) 2つの画面を開いたまま使う（古い画面からの保存で、新しい記録が消えないこと）
  { const c = await b.newContext(opt); const a = await c.newPage(), q = await c.newPage(); hook(a); hook(q);
    await a.goto(BASE + '#advice', { waitUntil: 'networkidle' });          // 写し（アドバイス）を開いたまま
    await q.goto(ROOT + 'index.html#record', { waitUntil: 'networkidle' }); // もとのアプリで記録
    await q.click('[data-action="pain"][data-slot="pm"][data-value="3"]');
    await a.waitForTimeout(400);
    const t1 = (await a.locator('.stats').first().innerText()).replace(/\s+/g, ' ');
    check('もとのアプリで付けた記録が、開いたままの写しに反映される', /記録した日 1／30日/.test(t1) && /頭痛があった日 1日/.test(t1), t1);
    await a.click('[data-action="nav"][data-view="record"]');
    await a.click('[data-action="impact"][data-value="2"]');               // 写しで保存
    const st = await a.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY); const d = Object.values(st.days)[0];
    check('写しで保存しても、もとのアプリの記録が残る', d.pain.pm === 3 && d.impact === 2, JSON.stringify({ pain: d.pain, impact: d.impact }));
    await c.close(); }
  // ---- 4b) 保存の読み直し：保存が空のとき・保存に失敗したあと・メモの入力中
  { const c = await b.newContext(opt); const p = await c.newPage(); hook(p);
    const visible = () => p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await p.goto(BASE + '#settings', { waitUntil: 'networkidle' });        // 保存が空の端末
    await p.evaluate(() => { const el = document.querySelector('input[type="file"]'); if (el) el.dataset.mark = '1'; window.__viewEl = document.querySelector('#view').firstElementChild; });
    await visible(); await p.waitForTimeout(100);
    const same = await p.evaluate(() => ({ view: window.__viewEl === document.querySelector('#view').firstElementChild, file: document.querySelectorAll('input[type="file"][data-mark="1"]').length, anyFile: document.querySelectorAll('input[type="file"]').length }));
    check('保存が空のとき、画面に戻っても画面を作り直さない（ファイルを選ぶ欄がそのまま）', same.view && (same.anyFile === 0 || same.file === 1), JSON.stringify(same));
    // 保存に失敗したあと：手元の記録が残る
    await p.goto(BASE + '#record', { waitUntil: 'networkidle' });
    await p.evaluate(() => { window.__realSet = Storage.prototype.setItem; Storage.prototype.setItem = function (k) { if (String(k).indexOf('ftz-headache-diary') === 0) throw new Error('quota'); return window.__realSet.apply(this, arguments); }; });
    await p.click('[data-action="pain"][data-slot="pm"][data-value="2"]');
    await visible(); await p.waitForTimeout(100);
    const kept = await p.locator('[data-action="pain"][data-slot="pm"][data-value="2"][aria-pressed="true"]').count();
    check('保存に失敗したあと、画面に戻っても、手元の記録が画面に残る', kept >= 1, 'pressed=' + kept);
    await p.evaluate(() => { Storage.prototype.setItem = window.__realSet; });
    await c.close(); }
  { const c = await b.newContext(opt); const a = await c.newPage(), q = await c.newPage(); hook(a); hook(q);
    // メモを入力している途中に、もう一方の画面が別の日を保存しても、どちらも残る
    await a.goto(BASE + '#record', { waitUntil: 'networkidle' });
    await a.click('[data-action="pain"][data-slot="pm"][data-value="1"]');
    await q.goto(ROOT + 'index.html#record', { waitUntil: 'networkidle' });
    const open = await a.locator('textarea').count();
    if (!open) await a.click('[data-action="optional-toggle"]');
    const ta = a.locator('textarea#memo');
    await ta.focus(); await a.keyboard.type('memo-test');
    await q.evaluate(([k]) => { const d = JSON.parse(localStorage.getItem(k)); const dt = new Date(Date.now() + 9 * 3600e3 - 5 * 86400e3).toISOString().slice(0, 10); d.days[dt] = { pain: { am: null, pm: 2, night: null }, impact: null, meds: [], menstruation: false, painType: null, symptoms: [], triggers: [], memo: '' }; localStorage.setItem(k, JSON.stringify(d)); }, [KEY]);
    await a.waitForTimeout(1200);                                           // メモの保存（0.7秒後）を待つ
    const st = await a.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
    const ds = Object.values(st.days);
    check('メモの入力中に、もう一方の画面が保存した日も残り、メモも保存される', ds.length === 2 && ds.some(d => d.memo === 'memo-test') && ds.some(d => d.pain.pm === 2), JSON.stringify(ds.map(d => [d.pain.pm, d.memo])));
    await c.close(); }
  // ---- 5) 計算で問題が起きても、画面が真っ白にならない
  { const c = await b.newContext(opt); const p = await c.newPage();
    await p.goto(BASE + '?demo#record', { waitUntil: 'networkidle' });
    await p.evaluate(() => { HDAdvice.analyze = () => { throw new Error('test'); }; });
    await p.click('[data-action="nav"][data-view="advice"]');
    await p.waitForSelector('.adv-lead');
    const txt = await p.locator('#view').innerText();
    check('計算の問題のときは、おわびの文と共通の説明だけを出す', /いまは、記録に合わせたアドバイスを表示できません/.test(txt) && /頭痛薬の使い方の基本/.test(txt) && await p.locator('.nav button').count() === 5, 'nav=' + await p.locator('.nav button').count() + ' ' + txt.replace(/\s+/g, ' ').slice(0, 160));
    await c.close(); }
  // ---- 6) 設定の説明（同じ記録を使っていること）
  { const c = await b.newContext(opt); const p = await c.newPage(); hook(p);
    await p.goto(BASE + '#settings', { waitUntil: 'networkidle' });
    const txt = await p.locator('#view').innerText();
    check('設定：もとのアプリと同じ記録であることの説明', /もとの「頭痛ダイアリー」と同じ記録/.test(txt) && /もとの「頭痛ダイアリー」の記録も、いっしょに消えます/.test(txt), '');
    await p.goto(ROOT + 'index.html#settings', { waitUntil: 'networkidle' });
    check('もとのアプリの設定の文は変わっていない', !/もとの「頭痛ダイアリー」/.test(await p.locator('#view').innerText()), '');
    await c.close(); }
  console.log('ERRORS:', errs.length ? [...new Set(errs)] : 'none');
  console.log(bad ? 'NG ' + bad + '件' : 'すべてOK');
  await b.close();
  process.exit(bad || errs.length ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
