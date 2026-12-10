/* =====================================================================================
   アドバイスの判定ルールのテスト（総当たり＋見本の例）
   使い方：  node plus/tests/advice.test.js
   ・plus/index.html の中の「設定」「アドバイスの計算」「見本の例」の3つのブロックだけを読み込んで実行します。
   ・期待値は、このファイルの中で設定の数字（CONFIG.advice）から別に計算しています。
     院長が基準の数字を変えても、テストはその数字に合わせて確認します。
   ===================================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
function block(re, name) { const m = html.match(re); if (!m) throw new Error('ブロックが見つかりません: ' + name); return m[1]; }
const ctx = vm.createContext({ console });
vm.runInContext(block(/<script>\s*(\/\*[\s\S]*?const CONFIG = \{[\s\S]*?)<\/script>/, '設定'), ctx);
vm.runInContext(block(/<script id="advice-engine">([\s\S]*?)<\/script>/, '計算'), ctx);
vm.runInContext(block(/<script id="advice-examples">([\s\S]*?)<\/script>/, '見本の例'), ctx);
const CONFIG = vm.runInContext('CONFIG', ctx), H = ctx.HDAdvice, EX = ctx.HDExamples;
const A = CONFIG.advice, O = CONFIG.options, P = A.periodDays;

let total = 0, failed = 0; const fails = []; const groups = [];
function ok(cond, msg) { total++; if (!cond) { failed++; if (fails.length < 40) fails.push(msg); } }
function eq(a, b, msg) { ok(JSON.stringify(a) === JSON.stringify(b), msg + '  期待=' + JSON.stringify(b) + ' 実際=' + JSON.stringify(a)); }
function group(name, fn) { const t0 = total, f0 = failed; fn(); groups.push([name, total - t0, failed - f0]); }

/* ---- 道具 ---- */
const TODAY = '2026-12-03';
const pad2 = n => (n < 10 ? '0' : '') + n;
function addDays(s, n) { const p = s.split('-').map(Number); const d = new Date(p[0], p[1] - 1, p[2]); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
function dowOf(s) { const p = s.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]).getDay(); }
function builder(today) {
  const days = {};
  const b = {
    days,
    set(off, o) {
      o = o || {}; const p = o.p || [0, 0, 0];
      days[addDays(today, -off)] = { pain: { am: p[0], pm: p[1], night: p[2] }, impact: o.i == null ? 0 : o.i,
        meds: (o.m || []).map(x => ({ name: x[0], time: x[1] || '', effect: x[2] || null })),
        menstruation: !!o.mens, painType: o.type || null, symptoms: o.sym || [], triggers: o.trig || [], memo: '' };
      return b;
    },
    fill(a, z) { for (let k = a; k <= z; k++) if (!days[addDays(today, -k)]) b.set(k, {}); return b; },
  };
  return b;
}
const ids = an => an.cards.map(c => c.id);
const hasCard = (an, id) => ids(an).indexOf(id) >= 0;
const run = (b, opts, today) => H.analyze(b.days, today || TODAY, opts || {});
const classes = A.medClasses.concat([A.unknownClass]);
const sampleName = c => (c.keywords && c.keywords[0]) || 'なぞの薬';
const need = A.moh.sustainedWindows, CHRONIC = A.frequency.chronicDays;
function stateOracle(d0, limit, caution, prev) {   // prev＝前の期間の日数の並び
  if (!(limit > 0)) return 'ok';
  if (d0 >= limit) return (need > 1 && prev.slice(0, need - 1).every(d => d >= limit) && prev.length >= need - 1) ? 'sustained' : 'over';
  if (caution > 0 && d0 >= caution) return 'approach';
  return 'ok';
}
/* 薬の日数の段階と、直近の頭痛の日数から、出るはずの薬のカード */
const mohCardOracle = (level, headacheDays) => level === 'ok' ? [] : (level === 'sustained' && headacheDays >= CHRONIC ? ['moh_criteria'] : ['moh_' + level]);
const RANK = { ok: 0, approach: 1, over: 2, sustained: 3 };
const maxState = list => list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');
const mohCards = an => ids(an).filter(x => x.indexOf('moh_') === 0);
/* 二項分布の上側の確率（テスト用に、計算部分とは別の書き方で実装：組み合わせの数から直接） */
function tailOracle(k, n, p) {
  if (k <= 0) return 1; if (k > n) return 0;
  let sum = 0;
  for (let i = k; i <= n; i++) { let c = 1; for (let j = 0; j < i; j++) c = c * (n - j) / (j + 1); sum += c * Math.pow(p, i) * Math.pow(1 - p, n - i); }
  return Math.min(1, sum);
}

/* ============ 1. 設定の点検 ============ */
group('設定の点検（文面・種類分けの辞書）', () => {
  const allowed = {
    few_records: ['period', 'n'], freq_chronic: ['period', 'n'], moh_criteria: ['hd', 'period'], moh_sustained: ['period'], moh_over: ['period'], moh_approach: ['period'],
    freq_prevent: ['period', 'n'], untreated: ['period', 'n'], effect_poor: ['rated', 'poor', 'hours', 'n', 'period'], late_intake: ['hours', 'n', 'period'],
    trend_up: ['period', 'n', 'prev'], aura_note: ['period', 'n'], trend_down: ['period', 'n', 'prev'], effect_good: ['rated', 'good', 'period'], no_headache: ['period', 'n'],
    trigger: ['name', 'n', 'period'], mens: ['cycles', 'hits', 'period'], weekend: ['days', 'wr', 'wh', 'dr', 'dh', 'period'], morning: ['n', 'hd', 'period'],
    attack_migraine_like: ['n', 'period'], attack_tension_like: ['n', 'period'],
  };
  const texts = [];   // [場所, 文]
  Object.keys(allowed).forEach(id => {
    const c = A.cards[id];
    ok(!!c, 'カードの文面がありません: ' + id);
    if (!c) return;
    ok(typeof c.title === 'string' && c.title.length > 0, id + ' の見出しが空です');
    const parts = [c.title, c.fact, c.factLate, c.factImpact, c.factMeds].concat(c.tips || []).filter(x => x != null);
    if (id !== 'trigger') ok(Array.isArray(c.tips) && c.tips.length >= 1, id + ' の「できること」がありません');
    parts.forEach(s => {
      (s.match(/\{(\w+)\}/g) || []).forEach(v => ok(allowed[id].indexOf(v.slice(1, -1)) >= 0, id + ' に使えない置き換え文字があります: ' + v));
      texts.push(['cards.' + id, s]);
    });
  });
  Object.keys(A.cards).forEach(id => ok(!!allowed[id], 'テストが知らないカードがあります（テストに追加してください）: ' + id));
  O.triggers.forEach(t => { const tips = A.triggerTips[t.id]; ok(Array.isArray(tips) && tips.length >= 1, 'きっかけ「' + t.label + '」の「できること」がありません'); (tips || []).forEach(s => texts.push(['triggerTips.' + t.id, s])); });
  Object.keys(A.triggerTips).forEach(id => ok(O.triggers.some(t => t.id === id), 'triggerTips に、選択肢にないきっかけがあります: ' + id));
  A.medBasics.forEach(s => texts.push(['medBasics', s]));
  A.basics.forEach(b => texts.push(['basics', b.body]));
  A.about.forEach(s => texts.push(['about', s]));
  ok(A.medNew && Array.isArray(A.medNew.items), 'medNew.items がありません（表示しないときは空の [] にしてください）');
  ((A.medNew && A.medNew.items) || []).forEach(s => texts.push(['medNew', s]));
  classes.forEach(c => { if (c.tableNote) texts.push(['medClasses.' + c.id + '.tableNote', c.tableNote]); });
  ['intro', 'priorityNone', 'patternNone', 'medTableNote', 'medTableNoLimit', 'mohSustained', 'reviewNote'].forEach(k => texts.push(['text.' + k, A.text[k]]));
  ['mohItem', 'mohMulti', 'mohSustained'].forEach(k => (String(A.text[k]).match(/\{(\w+)\}/g) || []).forEach(v => ok(({ mohItem: ['label', 'days', 'limit'], mohMulti: ['days', 'limit'], mohSustained: ['months'] })[k].indexOf(v.slice(1, -1)) >= 0, 'text.' + k + ' に使えない置き換え文字があります: ' + v)));
  ok(typeof A.cards.freq_prevent.factImpact === 'string' && typeof A.cards.freq_prevent.factMeds === 'string', 'freq_prevent の factImpact / factMeds がありません');
  /* 文の長さ（クリニックの書き方のきまり：一文60字以内）。置き換え文字は2けたの数字として数える */
  texts.forEach(([where, s]) => {
    ok(typeof s === 'string' && s.length > 0, where + ' に空の文があります');
    String(s).replace(/\{\w+\}/g, '00').split('。').filter(x => x.trim()).forEach(sent => ok(sent.length <= 60, where + ' の文が60字をこえています（' + sent.length + '字）: ' + sent));
    ok(!/必ず|絶対|治ります|安全です|No\.?1|日本一|乱用/.test(s), where + ' に、効果の保証・最上級・「乱用」にあたる言葉があります: ' + s);
  });
  /* 種類分けの辞書 */
  const seenId = {}, seenKw = {};
  classes.forEach(c => {
    ok(!seenId[c.id], '薬の種類のidが重複しています: ' + c.id); seenId[c.id] = 1;
    ok(c.limitDays >= 0, 'limitDays が不正です: ' + c.id);
    ok(c.cautionDays >= 0 && (c.cautionDays === 0 || c.cautionDays < c.limitDays), 'cautionDays は 0 か、limitDays より小さい数にしてください: ' + c.id);
    ok(typeof c.acute === 'boolean' && typeof c.countTowardMoh === 'boolean', 'acute / countTowardMoh は true か false にしてください: ' + c.id);
    ok(!c.countTowardMoh || (c.acute && c.limitDays > 0), '目安の計算に入れる種類は、acute: true と limitDays が必要です: ' + c.id);
  });
  ok(A.moh.multiCautionDays === 0 || A.moh.multiCautionDays < A.moh.multiLimitDays, 'multiCautionDays は 0 か、multiLimitDays より小さい数にしてください');
  A.medClasses.forEach(c => c.keywords.forEach(k => { const n = H.normalizeName(k); ok(n.length > 0, '空のキーワードがあります: ' + c.id); ok(!seenKw[n] || seenKw[n] === c.id, 'キーワードが2つの種類に入っています: ' + k); seenKw[n] = c.id; }));
  A.medTableAlways.forEach(id => ok(!!seenId[id], 'medTableAlways に、ない種類があります: ' + id));
  CONFIG.options.presetMeds.forEach(n => ok(H.classifyMed(n) !== A.unknownClass.id, 'はじめから並ぶ薬「' + n + '」の種類が判別できません'));
  ok(A.moh.sustainedWindows >= 1 && A.moh.sustainedWindows <= 3, 'sustainedWindows は1〜3にしてください');
});

/* ============ 2. 薬の名前の種類分け ============ */
group('薬の名前の種類分け', () => {
  [['トリプタン', 'triptan'], ['イミグラン', 'triptan'], ['ｲﾐｸﾞﾗﾝ', 'triptan'], ['いみぐらん', 'triptan'], ['マクサルト RPD', 'triptan'], ['スマトリプタン錠50mg', 'triptan'],
   ['市販薬', 'combo'], ['市販の頭痛薬', 'combo'], ['イブ', 'combo'], ['イブA錠', 'combo'], ['イブクイック頭痛薬', 'combo'], ['バファリン', 'combo'], ['バファリンプレミアム', 'combo'],
   ['ロキソニンSプレミアム', 'combo'], ['ﾛｷｿﾆﾝｓプレミアム', 'combo'], ['SG配合顆粒', 'combo'], ['ｓｇ配合顆粒', 'combo'],
   ['イブプロフェン', 'simple'], ['ロキソニン', 'simple'], ['ロキソニンS', 'simple'], ['ろきそにん', 'simple'], ['カロナール', 'simple'], ['カロナール500', 'simple'], ['アセトアミノフェン', 'simple'],
   ['レイボー', 'ditan'], ['ラスミジタン', 'ditan'], ['ナルティーク', 'gepant'], ['リメゲパント', 'gepant'], ['五苓散', 'kampo'], ['呉茱萸湯', 'kampo'], ['ナウゼリン', 'antiemetic'],
   ['クリアミン', 'ergot'], ['トラムセット', 'opioid'], ['頭痛の薬A', 'other'], ['', 'other'], ['???', 'other'],
  ].forEach(([name, cls]) => eq(H.classifyMed(name), cls, '種類分け「' + name + '」'));
});

/* ============ 3. 薬の日数（1種類）の総当たり ============ */
group('薬の日数の目安：1種類 × 日数0〜30 × 前の2期間', () => {
  classes.forEach(c => {
    const L = c.limitDays, prevVals = [0, Math.max(0, L - 1), L, 30].filter((v, i, a) => a.indexOf(v) === i);
    for (let d0 = 0; d0 <= 30; d0++) prevVals.forEach(d1 => prevVals.forEach(d2 => {
      const b = builder(TODAY);
      [d0, d1, d2].forEach((d, w) => { for (let j = 0; j < d; j++) b.set(w * P + j, { p: [0, 1, 0], m: [[sampleName(c), '13:00', null]] }); });
      const an = run(b);
      const exp = c.countTowardMoh && d0 > 0 ? stateOracle(d0, L, c.cautionDays, [d1, d2]) : 'ok';
      eq(an.moh.level, exp, c.id + ' ' + [d0, d1, d2].join('/') + ' の判定');
      eq(mohCards(an), mohCardOracle(exp, d0), c.id + ' ' + [d0, d1, d2].join('/') + ' のカード');
      eq(hasCard(an, 'freq_chronic'), d0 >= CHRONIC && !(exp === 'sustained'), c.id + ' ' + [d0, d1, d2].join('/') + ' の「月の半分以上」');
      if (d0 > 0) { const it = an.moh.items.find(x => x.id === c.id); ok(it && it.days === d0, c.id + ' の日数の数え方 ' + d0); }
    }));
  });
});

/* ============ 4. 薬の日数（2種類の組み合わせ）の総当たり ============ */
group('薬の日数の目安：2種類の組み合わせ（重なる日も含む）', () => {
  const pairs = [['triptan', 'combo'], ['triptan', 'simple'], ['combo', 'simple'], ['triptan', 'gepant'], ['simple', 'ditan'], ['triptan', 'other'], ['combo', 'kampo']];
  pairs.forEach(([ia, ib]) => {
    const ca = H.classById(ia), cb = H.classById(ib);
    for (let a = 0; a <= 12; a++) for (let bb = 0; bb <= 16; bb += (bb < 12 ? 1 : 2)) for (let o = 0; o <= Math.min(a, bb); o += (o < 3 ? 1 : 3)) {
      const b = builder(TODAY);
      let k = 0;
      for (let j = 0; j < o; j++) b.set(k++, { p: [0, 1, 0], m: [[sampleName(ca), '10:00', null], [sampleName(cb), '15:00', null]] });
      for (let j = 0; j < a - o; j++) b.set(k++, { p: [0, 1, 0], m: [[sampleName(ca), '10:00', null]] });
      for (let j = 0; j < bb - o; j++) b.set(k++, { p: [0, 1, 0], m: [[sampleName(cb), '15:00', null]] });
      if (k > P) continue;
      const an = run(b);
      const sa = ca.countTowardMoh && a > 0 ? stateOracle(a, ca.limitDays, ca.cautionDays, []) : 'ok';
      const sb = cb.countTowardMoh && bb > 0 ? stateOracle(bb, cb.limitDays, cb.cautionDays, []) : 'ok';
      const used = (ca.countTowardMoh && a > 0 ? 1 : 0) + (cb.countTowardMoh && bb > 0 ? 1 : 0);
      const totalDays = (ca.countTowardMoh ? a : 0) + (cb.countTowardMoh ? bb : 0) - (ca.countTowardMoh && cb.countTowardMoh ? o : 0);
      const anyOver = RANK[sa] >= 2 || RANK[sb] >= 2;
      const sm = used >= 2 && !anyOver ? stateOracle(totalDays, A.moh.multiLimitDays, A.moh.multiCautionDays, []) : 'ok';
      const exp = maxState([sa, sb, sm]);
      eq(an.moh.level, exp, ia + '+' + ib + ' ' + [a, bb, o].join('/') + ' の判定');
      eq(an.moh.multi.days, totalDays, ia + '+' + ib + ' ' + [a, bb, o].join('/') + ' の合計日数');
      eq(mohCards(an), mohCardOracle(exp, a + bb - o), ia + '+' + ib + ' ' + [a, bb, o].join('/') + ' のカード');
      const acuteDays = (ca.acute ? a : 0) + (cb.acute ? bb : 0) - (ca.acute && cb.acute ? o : 0);
      eq(an.windows[0].acuteDays, acuteDays, ia + '+' + ib + ' ' + [a, bb, o].join('/') + ' の発作のときの薬の日数');
    }
  });
});

/* ============ 5. 頭痛の日数・支障の日数 ============ */
group('頭痛の日数 × 支障のあった日数', () => {
  for (let h = 0; h <= 30; h++) for (let i = 0; i <= h; i++) {
    const b = builder(TODAY);
    for (let j = 0; j < h; j++) b.set(j, { p: [0, 1, 0], i: j < i ? 1 : 0 });
    b.fill(0, 89);
    const an = run(b);
    eq(hasCard(an, 'freq_chronic'), h >= A.frequency.chronicDays, '頭痛' + h + '日 → 月の半分以上');
    eq(hasCard(an, 'freq_prevent'), h < A.frequency.chronicDays && i >= A.frequency.impactDays, '頭痛' + h + '日・支障' + i + '日 → 予防の相談');
    eq(an.summary.headache, h, 'まとめの頭痛日数');
  }
});

/* ============ 5b. 予防の治療の相談（支障の日数 × 薬を飲んだ日数 × 薬の種類） ============ */
group('予防の相談：支障のあった日数 × 薬を飲んだ日数 × 薬の種類', () => {
  ['gepant', 'triptan', 'simple', 'combo', 'ditan', 'kampo', 'other'].forEach(id => {
    const c = H.classById(id);
    for (let m = 0; m <= 16; m++) for (let i = 0; i <= 4; i++) for (const extra of [0, 4]) {
      const b = builder(TODAY);
      for (let j = 0; j < m; j++) b.set(j, { p: [0, 1, 0], i: j < i ? 1 : 0, m: [[sampleName(c), '13:00', null]] });
      for (let j = 0; j < extra; j++) b.set(m + j, { p: [0, 1, 0], i: 0 });      // 薬を飲まなかった頭痛の日
      for (let j = m; j < i; j++) b.set(20 + j, { p: [0, 0, 0], i: 1 });           // 支障だけあった日（薬の日数より多いとき）
      const an = run(b);
      const level = c.countTowardMoh && m > 0 ? stateOracle(m, c.limitDays, c.cautionDays, [0, 0]) : 'ok';
      const h = m + extra, chronic = h >= CHRONIC, high = RANK[level] >= RANK.over;
      const byImpact = i >= A.frequency.impactDays, byMeds = level === 'ok' && c.acute && A.moh.manyDays > 0 && m >= A.moh.manyDays;
      const exp = !chronic && !high && (byImpact || byMeds);
      eq(hasCard(an, 'freq_prevent'), exp, id + ' 薬' + m + '日・支障' + i + '日・ほかの頭痛' + extra + '日 → 予防の相談');
      if (exp && hasCard(an, 'freq_prevent')) eq(an.cards.find(x => x.id === 'freq_prevent').facts.length, (byImpact ? 1 : 0) + (byMeds ? 1 : 0), id + ' 薬' + m + '日・支障' + i + '日 の「記録から」の行数');
    }
  });
});

/* ============ 6. がまんした日 ============ */
group('がまんした日（薬の記録なし）× 薬を飲んだ日', () => {
  const tri = H.classById('triptan');
  for (let u = 0; u <= 8; u++) for (let t = 0; t <= 12; t++) for (const pain of [1, 2, 3]) {
    const b = builder(TODAY);
    let k = 0;
    for (let j = 0; j < u; j++) b.set(k++, { p: [0, pain, 0] });
    for (let j = 0; j < t; j++) b.set(k++, { p: [0, 2, 0], m: [['トリプタン', '13:00', null]] });
    const an = run(b);
    const level = t > 0 ? stateOracle(t, tri.limitDays, tri.cautionDays, [0, 0]) : 'ok';
    eq(hasCard(an, 'untreated'), level === 'ok' && pain >= A.untreated.minPain && u >= A.untreated.minDays, 'がまん' + u + '日（痛み' + pain + '）・薬' + t + '日');
  }
});

/* ============ 7. 効き目 ============ */
group('効き目の記録（○ △ × の回数）', () => {
  for (let g = 0; g <= 6; g++) for (let s = 0; s <= 6; s++) for (let n = 0; n <= 6; n++) for (const unr of [0, 2]) {
    const b = builder(TODAY);
    let k = 0;
    const put = (e, cnt) => { for (let j = 0; j < cnt; j++) b.set(k++, { p: [0, 1, 0], m: [['五苓散', '13:00', e]] }); };
    put('good', g); put('some', s); put('none', n); put(null, unr);
    const an = run(b), rated = g + s + n;
    const poor = rated >= A.effect.minRated && (s + n) / rated >= A.effect.poorRatio;
    const good = rated >= A.effect.minRated && g / rated >= A.effect.goodRatio;
    eq(hasCard(an, 'effect_poor'), poor, '効き目 ○' + g + ' △' + s + ' ×' + n + ' → 効きにくい');
    eq(hasCard(an, 'effect_good'), good, '効き目 ○' + g + ' △' + s + ' ×' + n + ' → よく効く');
    ok(!(hasCard(an, 'effect_poor') && hasCard(an, 'effect_good')), '「効きにくい」と「よく効く」が同時に出ています');
  }
});

/* ============ 8. 飲むのが遅めだった日 ============ */
group('飲むのが遅めだった日（痛みの時間帯 × 飲んだ時刻）', () => {
  const toMin = t => { const m = /^(\d+):(\d+)$/.exec(t); return Number(m[1]) * 60 + Number(m[2]); };
  const slots = O.timeSlots.map(s => s.id);
  const pains = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [2, 2, 0], [0, 3, 3], [1, 0, 2]];
  pains.forEach(p => { for (let hr = 0; hr < 24; hr++) for (const mm of ['00', '59']) for (const cnt of [1, 2, 3]) {
    const b = builder(TODAY), time = pad2(hr) + ':' + mm;
    for (let j = 0; j < cnt; j++) b.set(j, { p, m: [['五苓散', time, null], ['五苓散', '23:59', null]] });
    const an = run(b);
    const first = slots[p.findIndex(v => v >= 1)], end = A.late.slotEnd[first];
    const late = !!end && toMin(time) >= toMin(end) + A.late.gapHours * 60;
    eq(an.windows[0].lateDays, late ? cnt : 0, '痛み' + p.join('') + ' 服用' + time + ' ×' + cnt + ' の遅めの日数');
    eq(hasCard(an, 'late_intake'), late && cnt >= A.late.minDays, '痛み' + p.join('') + ' 服用' + time + ' ×' + cnt + ' のカード');
  } });
  /* 時刻の記録がない薬は、遅めとは数えない */
  const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(j, { p: [2, 2, 2], m: [['五苓散', '', null]] });
  eq(run(b).windows[0].lateDays, 0, '時刻なしは数えない');
});

/* ============ 9. 前の期間とのくらべ ============ */
group('前の30日とのくらべ（増えた・減った）', () => {
  for (let a = 0; a <= 12; a++) for (let c = 0; c <= 12; c++) for (const rec of ['full', 'few']) {
    const b = builder(TODAY);
    for (let j = 0; j < c; j++) b.set(j * 2, { p: [0, 1, 0] });
    for (let j = 0; j < a; j++) b.set(P + j * 2, { p: [0, 1, 0] });
    if (rec === 'full') b.fill(0, 59);
    const an = run(b), can = rec === 'full';
    eq(hasCard(an, 'trend_up'), can && c - a >= A.trend.up, '前' + a + '日→今' + c + '日（' + rec + '）増えた');
    eq(hasCard(an, 'trend_down'), can && a - c >= A.trend.down, '前' + a + '日→今' + c + '日（' + rec + '）減った');
  }
});

/* ============ 10. きっかけ ============ */
group('きっかけ（7種類 × 0〜3日）の総当たり', () => {
  const T = O.triggers, n = T.length, combos = Math.pow(4, n);
  for (let code = 0; code < combos; code++) {
    const cnt = []; let x = code;
    for (let i = 0; i < n; i++) { cnt.push(x % 4); x = Math.floor(x / 4); }
    const b = builder(TODAY);
    for (let d = 0; d < 3; d++) b.set(d, { p: [0, 1, 0], trig: T.filter((t, i) => cnt[i] > d).map(t => t.id) });
    const an = run(b);
    const exp = T.map((t, i) => ({ id: t.id, n: cnt[i], i })).filter(t => t.n >= A.trigger.minCount).sort((p, q) => q.n - p.n || p.i - q.i).slice(0, A.trigger.maxCards).map(t => 'trigger_' + t.id);
    eq(ids(an).filter(s => s.indexOf('trigger_') === 0), exp, 'きっかけ ' + cnt.join(''));
  }
  /* 頭痛のない日に選んだきっかけは数えない */
  const b = builder(TODAY); for (let d = 0; d < 5; d++) b.set(d, { p: [0, 0, 0], trig: ['stress'] });
  ok(!hasCard(run(b), 'trigger_stress'), '頭痛のない日のきっかけは数えない');
});

/* ============ 11. 生理の前後 ============ */
group('生理の前後（回数 × 頭痛が重なった回 × ずれ）', () => {
  const c = A.mens;
  for (let cyc = 0; cyc <= 4; cyc++) for (let mask = 0; mask < (1 << cyc); mask++) for (const shift of [-3, -2, -1, 0, 1, 2, 3]) for (const busy of [false, true]) for (const show of [true, false]) {
    const b = builder(TODAY), starts = [];
    for (let i = 0; i < cyc; i++) starts.push(10 + i * 28);                 // 何日前に始まったか（新しい順）
    starts.forEach((s, i) => {
      for (let d = 0; d < 5; d++) b.set(s - d, { mens: true });
      if (mask & (1 << i)) { const k = s - shift; b.set(k, { p: [0, 1, 0], mens: k <= s && k > s - 5 }); }
    });
    if (busy) for (let k = 0; k < 30; k += 2) { const key = addDays(TODAY, -k); if (!b.days[key] || !b.days[key].menstruation) b.set(k, { p: [0, 1, 0] }); }
    b.fill(0, 130);
    const an = run(b, { showMenstruation: show });
    const inWin = shift >= -c.daysBefore && shift <= c.daysAfterStart;
    const recent = starts.filter(s => s <= c.lookbackDays - 1).slice(0, 3);
    let hits = 0;
    recent.forEach(s => { const i = starts.indexOf(s); if (busy) { let any = false; for (let k = s + c.daysBefore; k >= s - c.daysAfterStart; k--) { const dd = b.days[addDays(TODAY, -k)]; if (dd && Math.max(dd.pain.am, dd.pain.pm, dd.pain.night) >= 1) any = true; } if (any) hits++; } else if ((mask & (1 << i)) && inWin) hits++; });
    /* 偏りの確率を別計算：期間（lookbackDays＋前の daysBefore 日）で、頭痛の日が「生理の前後」に入った数 */
    let allRec = 0, allHead = 0, inDays = 0, inHead = 0;
    const isHd = k => { const dd = b.days[addDays(TODAY, -k)]; return !!dd && Math.max(dd.pain.am, dd.pain.pm, dd.pain.night) >= 1; };
    for (let k = c.lookbackDays - 1 + c.daysBefore; k >= 0; k--) {
      if (!b.days[addDays(TODAY, -k)]) continue;
      const within = recent.some(s => k <= s + c.daysBefore && k >= s - c.daysAfterStart);
      allRec++; if (isHd(k)) allHead++;
      if (within) { inDays++; if (isHd(k)) inHead++; }
    }
    const pv = allRec ? tailOracle(inHead, allHead, inDays / allRec) : 1;
    const exp = show && recent.length >= c.minCycles && hits >= c.minHits && pv <= c.alpha;
    eq(hasCard(an, 'mens'), exp, '生理' + cyc + '回 重なり' + mask.toString(2) + ' ずれ' + shift + (busy ? ' 頭痛多い' : '') + (show ? '' : ' 生理の欄オフ'));
    if (show) { eq(an.mens.cycles, recent.length, '生理の回数 ' + cyc); eq(an.mens.hits, hits, '重なった回数 ' + cyc + '/' + mask + '/' + shift + '/' + busy); }
  }
});

/* ============ 12. 土日 ============ */
group('土日と平日（頭痛のあった日数の組み合わせ）', () => {
  const c = A.weekend;
  const we = [], wd = [];
  for (let k = 0; k < c.lookbackDays; k++) { const w = dowOf(addDays(TODAY, -k)); (w === 0 || w === 6 ? we : wd).push(k); }
  for (let a = 0; a <= we.length; a += 1) for (let d = 0; d <= wd.length; d += 3) for (const rec of ['full', 'weekendOnly']) {
    const b = builder(TODAY);
    we.slice(0, a).forEach(k => b.set(k, { p: [0, 1, 0] }));
    wd.slice(0, d).forEach(k => b.set(k, { p: [0, 1, 0] }));
    if (rec === 'full') b.fill(0, c.lookbackDays - 1); else we.forEach(k => { if (!b.days[addDays(TODAY, -k)]) b.set(k, {}); });
    const an = run(b);
    const wr = we.length, dr = rec === 'full' ? wd.length : d;
    const pv = tailOracle(a, a + d, wr / (wr + dr));
    const exp = wr >= c.minWeekendRecorded && dr >= c.minWeekdayRecorded && a >= c.minWeekendHeadache && (a / wr) >= c.ratio * (d / dr) && pv <= c.alpha;
    eq(hasCard(an, 'weekend'), exp, '土日' + a + '/' + wr + ' 平日' + d + '/' + dr);
  }
});

/* ============ 12b. 偶然かどうかの計算 ============ */
group('偏りの確率の計算（二項分布）', () => {
  for (let n = 0; n <= 40; n += 1) for (let k = 0; k <= n + 1; k++) for (const p of [0, 0.05, 0.15, 0.283, 0.5, 0.9, 1]) {
    const a = H.binomTail(k, n, p), e = (p <= 0 ? (k <= 0 ? 1 : 0) : p >= 1 ? (k <= n ? 1 : 0) : tailOracle(k, n, p));
    ok(Math.abs(a - e) < 1e-9, '二項分布 k=' + k + ' n=' + n + ' p=' + p + ' 期待=' + e + ' 実際=' + a);
  }
});

/* ============ 13. 朝から ============ */
group('午前から痛い日 × それ以外の日', () => {
  for (let a = 0; a <= 12; a++) for (let o = 0; o <= 12; o++) {
    const b = builder(TODAY);
    let k = 0;
    for (let j = 0; j < a; j++) b.set(k++, { p: [1, j % 2, 0] });
    for (let j = 0; j < o; j++) b.set(k++, { p: [0, j % 2 ? 1 : 0, j % 2 ? 0 : 1] });
    const an = run(b), h = a + o;
    eq(hasCard(an, 'morning'), a >= A.morning.minDays && h > 0 && a / h >= A.morning.ratio, '午前から' + a + '日 / そのほか' + o + '日');
  }
});

/* ============ 14. 痛み方・症状 ============ */
group('頭痛のときの過ごし方（痛み方 × 症状）', () => {
  const types = [null, 'throb', 'tight', 'other'], syms = [[], ['nausea'], ['photo'], ['phono'], ['aura'], ['dizzy'], ['nausea', 'photo', 'phono']];
  types.forEach(t => syms.forEach(sy => { for (let n = 0; n <= 4; n++) {
    const b = builder(TODAY);
    for (let j = 0; j < n; j++) b.set(j, { p: [0, 1, 0], type: t, sym: sy });
    const an = run(b);
    const mig = t === 'throb' || sy.some(s => ['nausea', 'photo', 'phono'].indexOf(s) >= 0);
    const tth = !mig && t === 'tight';
    eq(hasCard(an, 'attack_migraine_like'), mig && n >= A.attack.minDays, '痛み方' + t + ' 症状' + sy.join('+') + ' ×' + n + ' ズキズキ');
    eq(hasCard(an, 'attack_tension_like'), tth && n >= A.attack.minDays, '痛み方' + t + ' 症状' + sy.join('+') + ' ×' + n + ' 締めつけ');
    eq(hasCard(an, 'aura_note'), sy.indexOf('aura') >= 0 && n >= 1, '前兆 ×' + n);
  } }));
});

/* ============ 15. 記録が少ない・頭痛なし ============ */
group('記録した日数（少ない／頭痛なし）', () => {
  for (let r = 0; r <= 30; r++) for (const h of [0, 1]) {
    const b = builder(TODAY);
    for (let j = 0; j < r; j++) b.set(j, { p: [0, j < h ? 1 : 0, 0] });
    const an = run(b);
    eq(hasCard(an, 'few_records'), r < A.minRecordedDays, '記録' + r + '日 → 記録が少ない');
    eq(hasCard(an, 'no_headache'), r >= A.minRecordedDays && Math.min(h, r) === 0, '記録' + r + '日・頭痛' + Math.min(h, r) + '日 → 頭痛なし');
    eq(an.summary.recorded, r, 'まとめの記録日数');
  }
});

/* ============ 16. 見本の例 ============ */
group('見本の例（' + EX.list.length + '件 × 日付を変えて確認）', () => {
  const dates = [TODAY, '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2027-01-01', '2027-03-01', '2028-02-29', '2028-03-01', '2026-12-31'];
  const seen = {};
  EX.list.forEach(e => {
    ok(!seen[e.id], '例のidが重複しています: ' + e.id); seen[e.id] = 1;
    ok(e.title && e.note && Array.isArray(e.expect), '例の説明が足りません: ' + e.id);
    dates.forEach(t => {
      const an = H.analyze(e.build(t).days, t, { showMenstruation: true });
      eq(ids(an).slice().sort(), e.expect.slice().sort(), '例「' + e.title + '」（' + t + '）に出るアドバイス');
    });
  });
});

/* ============ 17. でたらめな記録でもこわれないこと ============ */
group('でたらめな記録 3,000通り（こわれない・文が正しい・日数が増えると注意が下がらない）', () => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const names = ['トリプタン', '市販薬', 'ロキソニン', 'カロナール', 'イブ', 'レイボー', 'ナルティーク', '五苓散', 'ナウゼリン', 'なぞの薬', ''];
  const validLevels = ['alert', 'caution', 'info', 'good'], validGroups = ['priority', 'good', 'pattern'];
  for (let it = 0; it < 3000; it++) {
    const b = builder(TODAY), density = rnd(), medRate = rnd();
    for (let k = 0; k < 120; k++) {
      if (rnd() > density) continue;
      const p = [0, 1, 2].map(() => (rnd() < 0.5 ? 0 : Math.floor(rnd() * 4)));
      const meds = []; while (rnd() < medRate && meds.length < 4) meds.push([pick(names), rnd() < 0.8 ? pad2(Math.floor(rnd() * 24)) + ':' + pad2(Math.floor(rnd() * 60)) : '', pick(['good', 'some', 'none', null])]);
      b.set(k, { p, i: pick([null, 0, 1, 2]), m: meds, mens: rnd() < 0.15, type: pick([null, 'throb', 'tight', 'other']),
        sym: O.symptoms.filter(() => rnd() < 0.2).map(s => s.id), trig: O.triggers.filter(() => rnd() < 0.2).map(t => t.id) });
    }
    let an;
    try { an = run(b, { showMenstruation: rnd() < 0.8 }); } catch (e) { ok(false, '例外が出ました: ' + e.message); continue; }
    const seen = {};
    an.cards.forEach(c => {
      ok(!seen[c.id], 'カードが重複しています: ' + c.id); seen[c.id] = 1;
      ok(validLevels.indexOf(c.level) >= 0 && validGroups.indexOf(c.group) >= 0, 'カードの種類が不正です: ' + c.id);
      [c.title].concat(c.facts, c.tips).forEach(s => ok(typeof s === 'string' && s.length > 0 && !/[{}]|undefined|NaN|null/.test(s), 'カードの文が不正です: ' + c.id + ' / ' + s));
    });
    ok(mohCards(an).length <= 1, '薬の日数のカードが2つ以上出ています');
    eq(mohCards(an), mohCardOracle(an.moh.level, an.summary.headache), '薬の日数の段階とカードの対応');
    ok(!(hasCard(an, 'moh_criteria') && hasCard(an, 'freq_chronic')), '「基準に当てはまる可能性」と「月の半分以上」が同時に出ています');
    eq(hasCard(an, 'freq_chronic') || hasCard(an, 'moh_criteria'), an.summary.headache >= CHRONIC, '頭痛が月の半分以上のときの案内');
    ok(!(hasCard(an, 'freq_chronic') && hasCard(an, 'freq_prevent')), '「月の半分以上」と「予防の相談」が同時に出ています');
    ok(!(hasCard(an, 'trend_up') && hasCard(an, 'trend_down')), '「増えた」と「減った」が同時に出ています');
    ok(!(hasCard(an, 'untreated') && an.moh.level !== 'ok'), '薬の日数に注意が出ているのに「がまんしない」が出ています');
    ok(!(hasCard(an, 'no_headache') && an.summary.headache > 0), '頭痛があるのに「頭痛なし」が出ています');
    /* トリプタンを飲んだ日を1日足しても、注意の段階は下がらない */
    const before = RANK[an.moh.level];
    let free = null; for (let k = 0; k < P; k++) { const d = b.days[addDays(TODAY, -k)]; if (!d || !d.meds.some(m => H.classifyMed(m.name) === 'triptan')) { free = k; break; } }
    if (free != null) {
      const key = addDays(TODAY, -free), old = b.days[key];
      b.days[key] = old ? Object.assign({}, old, { meds: old.meds.concat([{ name: 'トリプタン', time: '12:00', effect: null }]) }) : { pain: { am: 0, pm: 1, night: 0 }, impact: 0, meds: [{ name: 'トリプタン', time: '12:00', effect: null }], menstruation: false, painType: null, symptoms: [], triggers: [], memo: '' };
      ok(RANK[run(b).moh.level] >= before, 'トリプタンの日を足したら注意の段階が下がりました');
    }
  }
});

/* ============ 18. 確認用の全カード ============ */
group('確認用の表示（すべてのカード）', () => {
  const all = H.allCards(), got = all.map(c => c.id);
  Object.keys(A.cards).filter(id => id !== 'trigger').forEach(id => ok(got.indexOf(id) >= 0, '確認用の表示に出ていないカードがあります: ' + id));
  O.triggers.forEach(t => ok(got.indexOf('trigger_' + t.id) >= 0, '確認用の表示に出ていないきっかけがあります: ' + t.id));
  all.forEach(c => [c.title].concat(c.facts, c.tips).forEach(s => ok(typeof s === 'string' && s.length > 0 && !/[{}]|undefined|NaN/.test(s), '確認用の文が不正です: ' + c.id + ' / ' + s)));
});

/* ---- 結果 ---- */
console.log('アドバイスの判定テスト');
groups.forEach(g => console.log('  ' + (g[2] ? '×' : '○') + ' ' + g[0] + '：' + g[1].toLocaleString() + '件' + (g[2] ? '（うち不一致 ' + g[2] + '件）' : '')));
console.log('合計 ' + total.toLocaleString() + '件、不一致 ' + failed + '件');
if (failed) { console.log('\n不一致の内容（先頭' + fails.length + '件）:'); fails.forEach(f => console.log(' - ' + f)); process.exit(1); }
