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
      days[addDays(today, -off)] = { pain: { am: p[0], pm: p[1], night: p[2] }, impact: o.i === undefined ? 0 : o.i,   // i: null は「支障の記録なし」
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
const cardOf = (an, id) => an.cards.find(c => c.id === id);
/* 薬の日数の段階を、記録から別に計算する（名前と種類の対応は、計算部分を使わず、ここに直接書く） */
const CLS = { 'トリプタン': 'triptan', '市販薬': 'combo', 'ロキソニン': 'simple', 'カロナール': 'simple', 'イブ': 'combo', 'レイボー': 'ditan', 'ナルティーク': 'gepant',
  '五苓散': 'kampo', 'ナウゼリン': 'antiemetic', 'ミグシス': 'prevent', 'なぞの薬': 'other', '': 'other' };
const base3 = (d, limit, caution) => (!(limit > 0) ? 'ok' : d >= limit ? 'over' : (caution > 0 && d >= caution ? 'approach' : 'ok'));
function windowLevelOracle(days, today, w) {      // w＝0（直近）、1（その前）、2（さらに前）…　その期間だけを見た段階
  const perClass = {}, used = new Set(); let counted = 0;
  for (let k = w * P; k < (w + 1) * P; k++) {
    const d = days[addDays(today, -k)]; if (!d) continue;
    let any = false;
    new Set(d.meds.map(m => CLS[m.name])).forEach(id => { perClass[id] = (perClass[id] || 0) + 1; if (classes.find(c => c.id === id).countTowardMoh) { any = true; used.add(id); } });
    if (any) counted++;
  }
  const single = classes.map(c => (c.countTowardMoh ? base3(perClass[c.id] || 0, c.limitDays, c.cautionDays) : 'ok'));
  const multi = used.size >= 2 && single.indexOf('over') < 0 ? base3(counted, A.moh.multiLimitDays, A.moh.multiCautionDays) : 'ok';
  return maxState(single.concat([multi]));
}
function levelOracle(days, today) {                // 直近が目安以上で、その前の期間も続けて目安以上なら「続いている」
  const l0 = windowLevelOracle(days, today, 0);
  if (l0 !== 'over' || need <= 1) return l0;
  for (let w = 1; w < need; w++) if (windowLevelOracle(days, today, w) !== 'over') return 'over';
  return 'sustained';
}
const put = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]));   // 文面の置き換え（計算部分とは別に実装）
/* カードごとの「置き場所」と「重要度」の決まり（設計どおりかを確かめる表） */
const SPEC = {
  few_records: ['priority', 'info'], moh_criteria: ['priority', 'alert'], freq_chronic: ['priority', 'alert'], moh_sustained: ['priority', 'alert'],
  moh_over: ['priority', 'caution'], moh_approach: ['priority', 'caution'], freq_prevent: ['priority', 'info'], untreated: ['priority', 'caution'],
  effect_poor: ['priority', 'caution'], late_intake: ['priority', 'info'], trend_up: ['priority', 'caution'], aura_note: ['priority', 'info'],
  trend_down: ['good', 'good'], effect_good: ['good', 'good'], no_headache: ['good', 'good'],
  mens: ['pattern', 'info'], weekend: ['pattern', 'info'], morning: ['pattern', 'info'], attack_migraine_like: ['pattern', 'info'], attack_tension_like: ['pattern', 'info'],
};
function checkMeta(c, where) {
  const sp = c.id.indexOf('trigger_') === 0 ? ['pattern', 'info'] : SPEC[c.id];
  ok(!!sp, where + '：テストが知らないカードです: ' + c.id);
  if (sp) eq([c.group, c.level], sp, where + '：「' + c.id + '」の置き場所と重要度');
}
/* 薬ごとの効き目の目安（別計算）：記録が minRated 回以上あり、「よく効いた」が okDen 回中 okNum 回に満たない */
const effPoor = (good, rated) => rated >= A.effect.minRated && good * A.effect.okDen < rated * A.effect.okNum;
const effLine = (name, rated, good) => put(A.text.effItem, { name, rated, good });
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
    freq_prevent: ['period', 'n'], untreated: ['period', 'n'], effect_poor: ['days', 'hours', 'n', 'period'], late_intake: ['hours', 'n', 'period'],
    trend_up: ['period', 'n', 'prev'], aura_note: ['period', 'n'], trend_down: ['period', 'n', 'prev'], effect_good: ['days', 'period'], no_headache: ['period', 'n'],
    trigger: ['name', 'n', 'period'], mens: ['cycles', 'hits', 'before', 'until', 'period'], weekend: ['days', 'wr', 'wh', 'dr', 'dh', 'period'], morning: ['n', 'hd', 'days', 'period'],
    attack_migraine_like: ['n', 'period'], attack_tension_like: ['n', 'period'],
  };
  const texts = [];   // [場所, 文]
  Object.keys(allowed).forEach(id => {
    const c = A.cards[id];
    ok(!!c, 'カードの文面がありません: ' + id);
    if (!c) return;
    ok(typeof c.title === 'string' && c.title.length > 0, id + ' の見出しが空です');
    const parts = [c.title, c.fact, c.factLate, c.factHeadache, c.factImpact, c.factMeds, c.tipNausea].concat(c.tips || [], c.tipsTriptan || []).filter(x => x != null);
    if (id !== 'trigger') ok(Array.isArray(c.tips) && c.tips.length >= 1, id + ' の「できること」がありません');
    parts.forEach(s => {
      (s.match(/\{(\w+)\}/g) || []).forEach(v => ok(allowed[id].indexOf(v.slice(1, -1)) >= 0, id + ' に使えない置き換え文字があります: ' + v));
      texts.push(['cards.' + id, s]);
    });
  });
  Object.keys(A.cards).forEach(id => ok(!!allowed[id], 'テストが知らないカードがあります（テストに追加してください）: ' + id));
  Object.keys(A.cards).filter(id => id !== 'trigger').forEach(id => ok(!!SPEC[id], '重要度の表（SPEC）にないカードがあります: ' + id));
  O.triggers.forEach(t => { const tips = A.triggerTips[t.id]; ok(Array.isArray(tips) && tips.length >= 1, 'きっかけ「' + t.label + '」の「できること」がありません'); (tips || []).forEach(s => texts.push(['triggerTips.' + t.id, s])); });
  Object.keys(A.triggerTips).forEach(id => ok(O.triggers.some(t => t.id === id), 'triggerTips に、選択肢にないきっかけがあります: ' + id));
  A.medBasics.forEach(b => { ok(typeof b.head === 'string' && b.head.length > 0, 'medBasics に小見出し（head）のない項目があります'); texts.push(['medBasics', b.body]); });
  A.basics.forEach(b => { ok(typeof b.head === 'string' && b.head.length > 0, 'basics に小見出し（head）のない項目があります'); texts.push(['basics', b.body]); });
  A.about.forEach(s => texts.push(['about', s]));
  ok(A.medNew && Array.isArray(A.medNew.items), 'medNew.items がありません（表示しないときは空の [] にしてください）');
  ((A.medNew && A.medNew.items) || []).forEach(s => texts.push(['medNew', s]));
  classes.forEach(c => { if (c.tableNote) texts.push(['medClasses.' + c.id + '.tableNote', c.tableNote]); });
  ['intro', 'priorityNone', 'patternNone', 'medTableNote', 'medTableNoLimit', 'mohSustained', 'reviewNote'].forEach(k => texts.push(['text.' + k, A.text[k]]));
  ['mohItem', 'mohMulti', 'mohSustained', 'effItem', 'medTableLimit'].forEach(k => (String(A.text[k]).match(/\{(\w+)\}/g) || []).forEach(v => ok(({ mohItem: ['label', 'days', 'limit', 'max'], mohMulti: ['days', 'limit', 'max'], mohSustained: ['months'], effItem: ['name', 'rated', 'good'], medTableLimit: ['limit', 'max'] })[k].indexOf(v.slice(1, -1)) >= 0, 'text.' + k + ' に使えない置き換え文字があります: ' + v)));
  /* 日数の目安の言い方：{limit}（目安の日数）と {max}（その1日前）が、文に正しく入る */
  eq(put(A.text.medTableLimit, { limit: 10, max: 9 }).indexOf('{'), -1, 'text.medTableLimit の置き換え');
  ok(/\{limit\}|\{max\}/.test(A.text.medTableLimit) && /\{limit\}|\{max\}/.test(A.text.mohItem) && /\{limit\}|\{max\}/.test(A.text.mohMulti), '日数の目安の文に {limit} か {max} が入っていません');
  /* 「新しい種類の頭痛薬について」に書いた日数が、ラスミジタンの目安の設定と合っている */
  { const dt = classes.find(c => c.id === 'ditan'), txt = ((A.medNew && A.medNew.items) || []).join('');
    (txt.match(/月(\d+)日未満/g) || []).forEach(m => ok(!dt || !dt.countTowardMoh || Number(m.replace(/[^0-9]/g, '')) === dt.limitDays, 'medNew の「' + m + '」が、ラスミジタンの目安（月' + (dt && dt.limitDays) + '日）と合っていません'));
    (txt.match(/月(\d+)日まで/g) || []).forEach(m => ok(!dt || !dt.countTowardMoh || Number(m.replace(/[^0-9]/g, '')) === dt.limitDays - 1, 'medNew の「' + m + '」が、ラスミジタンの目安（月' + (dt && dt.limitDays - 1) + '日まで）と合っていません')); }
  ['factHeadache', 'factImpact', 'factMeds'].forEach(k => ok(typeof A.cards.freq_prevent[k] === 'string' && A.cards.freq_prevent[k].length > 0, 'freq_prevent の ' + k + ' がありません'));
  ok(typeof A.cards.effect_poor.tipNausea === 'string' && typeof A.cards.effect_poor.factLate === 'string', 'effect_poor の tipNausea / factLate がありません');
  ok(Array.isArray(A.cards.aura_note.tipsTriptan), 'aura_note の tipsTriptan がありません（足さないときは空の [] にしてください）');
  /* 基準の数字のつじつま */
  const E = A.effect, U = A.untreated, F = A.frequency;
  ok(E.minRated >= 1 && E.okNum >= 1 && E.okDen >= E.okNum && E.lookbackDays >= P, 'effect の数字が不正です（okNum は okDen 以下、lookbackDays は periodDays 以上）');
  ok(U.minPain >= 1 && U.minImpact >= 0 && U.minDays >= 1 && U.maxMedDays >= 1, 'untreated の数字が不正です');
  ok(F.chronicDays > 0 && F.impactDays >= 1 && F.frequentDays >= 0 && (F.frequentDays === 0 || F.frequentDays < F.chronicDays), 'frequency の数字が不正です（frequentDays は 0 か、chronicDays より小さい数）');
  ok(A.morning.lookbackDays >= 1 && A.morning.minDays >= 1 && A.morning.ratio > 0 && A.morning.ratio <= 1, 'morning の数字が不正です');
  ok(A.mens.minCycleDays >= 2 && A.mens.daysBefore >= 0 && A.mens.daysAfterStart >= 0 && A.mens.minHits <= 3 && A.mens.minCycles <= 3 && A.mens.alpha > 0 && A.mens.alpha <= 1, 'mens の数字が不正です');
  ok(A.attack.minDays >= 1 && A.attack.throbMinPain >= 1 && A.attack.tightMaxPain >= 1, 'attack の数字が不正です');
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
   ['ミグシス', 'prevent'], ['トリプタノール', 'prevent'], ['デパケンR', 'prevent'], ['インデラル', 'prevent'], ['アジョビ', 'prevent'], ['予防の薬', 'prevent'],
   ['アクイプタ', 'prevent'], ['アクイプタ錠60mg', 'prevent'], ['アトゲパント', 'prevent'], ['ナルティークOD錠', 'gepant'], ['リメゲパント', 'gepant'], ['レイボー錠100mg', 'ditan'], ['ゾーミッグRM', 'triptan'], ['エキセドリンA', 'combo'], ['ナロンエース', 'combo'],
  ].forEach(([name, cls]) => eq(H.classifyMed(name), cls, '種類分け「' + name + '」'));
  Object.keys(CLS).forEach(name => eq(H.classifyMed(name), CLS[name], 'テストで使う名前の種類分け「' + name + '」'));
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
      if (exp !== 'ok') {   // カードの「記録から」：その種類の行（日数と目安）と、続いているときの行
        const card = cardOf(an, mohCardOracle(exp, d0)[0]), line = put(A.text.mohItem, { label: c.label, days: d0, limit: L, max: L - 1 });
        const sus = exp === 'sustained' ? [put(A.text.mohSustained, { months: Math.round(need * P / 30) })] : [];
        const head = card.id === 'moh_criteria' ? [put(A.cards.moh_criteria.fact, { hd: d0, period: P })] : [];
        eq(card.facts, head.concat([line], sus), c.id + ' ' + [d0, d1, d2].join('/') + ' の「記録から」');
      }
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
      if (exp !== 'ok') {   // カードの「記録から」：目安に近い・目安以上の種類を設定の並び順に1行ずつ、合わせた日数の行は最後
        const order = classes.map(c => c.id), lines = [];
        [[ca, a, sa], [cb, bb, sb]].sort((x, y) => order.indexOf(x[0].id) - order.indexOf(y[0].id)).forEach(([c, d, st]) => { if (st !== 'ok') lines.push(put(A.text.mohItem, { label: c.label, days: d, limit: c.limitDays, max: c.limitDays - 1 })); });
        if (sm !== 'ok') lines.push(put(A.text.mohMulti, { days: totalDays, limit: A.moh.multiLimitDays, max: A.moh.multiLimitDays - 1 }));
        eq(cardOf(an, mohCards(an)[0]).facts, lines, ia + '+' + ib + ' ' + [a, bb, o].join('/') + ' の「記録から」');
      }
      const acuteDays = (ca.acute ? a : 0) + (cb.acute ? bb : 0) - (ca.acute && cb.acute ? o : 0);
      eq(an.windows[0].acuteDays, acuteDays, ia + '+' + ib + ' ' + [a, bb, o].join('/') + ' の発作のときの薬の日数');
      eq(an.summary.medDays, acuteDays, ia + '+' + ib + ' ' + [a, bb, o].join('/') + ' のまとめの「頭痛薬を飲んだ日」');
    }
  });
});

/* ============ 4b. 目安以上が続いているか ============ */
group('目安以上が続いているか（3つの期間の組み合わせ・薬の種類が入れ替わる場合）', () => {
  const T = H.classById('triptan'), C = H.classById('combo'), S = H.classById('simple'), ML = A.moh.multiLimitDays, half = Math.ceil(ML / 2);
  const SC = {
    'なし': [],
    'トリプタン目安ちょうど': [['トリプタン', T.limitDays]],
    'トリプタン目安の1日前': [['トリプタン', T.limitDays - 1]],
    '市販薬目安ちょうど': [['市販薬', C.limitDays]],
    '痛み止め目安ちょうど': [['ロキソニン', S.limitDays]],
    '痛み止め目安の1日前': [['ロキソニン', S.limitDays - 1]],
    '2種類を合わせて目安ちょうど': [['トリプタン', half], ['ロキソニン', ML - half]],          // 別々の日に飲む
    '2種類を合わせて目安の1日前': [['トリプタン', half], ['ロキソニン', ML - half - 1]],
    'ゲパントだけ20日': [['ナルティーク', 20]],
    '種類不明の薬で目安ちょうど': [['なぞの薬', A.unknownClass.limitDays]],
  };
  const fillWindows = lists => { const b = builder(TODAY); lists.forEach((list, w) => { let off = w * P; list.forEach(([name, n]) => { for (let j = 0; j < n; j++) b.set(off++, { p: [0, 1, 0], m: [[name, '13:00', null]] }); }); }); return b; };
  const keys = Object.keys(SC);
  keys.forEach(k0 => keys.forEach(k1 => keys.forEach(k2 => {
    const b = fillWindows([SC[k0], SC[k1], SC[k2]]), an = run(b), exp = levelOracle(b.days, TODAY), tag = [k0, k1, k2].join(' ← ');
    eq(an.moh.level, exp, tag + ' の段階');
    eq(mohCards(an), mohCardOracle(exp, an.summary.headache), tag + ' のカード');
    /* 表の印：「続いている」ときは、目安以上の行すべてに「続く」の印が付く。そうでなければ「続く」の印は付かない */
    an.moh.items.forEach(it => ok(exp === 'sustained' ? it.state !== 'over' : it.state !== 'sustained', tag + ' の表の印（' + it.id + '）'));
    ok(exp === 'sustained' ? an.moh.multi.state !== 'over' : an.moh.multi.state !== 'sustained', tag + ' の表の印（合わせた日数）');
    if (exp === 'sustained') ok(cardOf(an, mohCards(an)[0]).facts.indexOf(put(A.text.mohSustained, { months: Math.round(need * P / 30) })) >= 0, tag + ' の「続いています」の行');
  })));
  /* 日数の目安の文に {max}（目安の1日前）を使った場合も、正しい数字が入る（設定を一時的に書き換えて確かめる） */
  { const keep = [A.text.mohItem, A.text.mohMulti];
    A.text.mohItem = '{label}|{days}|{limit}|{max}'; A.text.mohMulti = 'multi|{days}|{limit}|{max}';
    try {
      const a1 = run(fillWindows([[['トリプタン', T.limitDays]]]));
      eq(cardOf(a1, mohCards(a1)[0]).facts[0], [T.label, T.limitDays, T.limitDays, T.limitDays - 1].join('|'), '{max} の置き換え（種類ごと）');
      const a2 = run(fillWindows([SC['2種類を合わせて目安ちょうど']]));
      ok(cardOf(a2, mohCards(a2)[0]).facts.indexOf(['multi', ML, ML, ML - 1].join('|')) >= 0, '{max} の置き換え（合わせた日数）');
    } finally { A.text.mohItem = keep[0]; A.text.mohMulti = keep[1]; }
  }
  /* はっきりした例（期待を直接書く。初期値のときだけ確認） */
  const lv = (...lists) => run(fillWindows(lists)).moh.level;
  if (T.limitDays === 10 && C.limitDays === 10 && S.limitDays === 15 && ML === 10 && need === 3 && P === 30) {
    eq(lv([['トリプタン', 10]], [['トリプタン', 10]], [['トリプタン', 10]]), 'sustained', '同じ薬で3期間');
    eq(lv([['トリプタン', 10]], [['市販薬', 10]], [['トリプタン', 10]]), 'sustained', '薬が入れ替わっても、3期間とも目安以上なら「続いている」');
    eq(lv([['トリプタン', 10]], [['トリプタン', 6], ['市販薬', 5]], [['トリプタン', 11]]), 'sustained', '途中の期間が「合わせて目安以上」でも「続いている」');
    eq(lv([['トリプタン', 5], ['ロキソニン', 6]], [['トリプタン', 5], ['ロキソニン', 6]], [['トリプタン', 5], ['ロキソニン', 6]]), 'sustained', '合わせた日数で3期間');
    eq(lv([['トリプタン', 5], ['ロキソニン', 6]], [['ロキソニン', 12]], [['ロキソニン', 12]]), 'over', '前の期間が痛み止めだけ12日（目安未満）なら「続いている」としない');
    eq(lv([['トリプタン', 10]], [['トリプタン', 9]], [['トリプタン', 10]]), 'over', '途中に目安未満の期間があれば「続いている」としない');
    eq(lv([['トリプタン', 10]], [['ナルティーク', 20]], [['トリプタン', 10]]), 'over', 'ゲパントだけの期間は、目安以上に数えない');
    eq(lv([['トリプタン', 9]], [['トリプタン', 10]], [['トリプタン', 10]]), 'approach', '直近が目安未満なら「続いている」としない');
    eq(lv([['トリプタン', 10]], [['トリプタン', 10]], []), 'over', '2期間だけでは「続いている」としない');
  }
});

/* ============ 5. 頭痛の日数・支障の日数 ============ */
group('頭痛の日数 × 支障のあった日数（薬の記録なし）', () => {
  const F = A.frequency, FP = A.cards.freq_prevent;
  for (let h = 0; h <= 30; h++) for (let i = 0; i <= h; i++) {
    const b = builder(TODAY);
    for (let j = 0; j < h; j++) b.set(j, { p: [0, 1, 0], i: j < i ? 1 : 0 });
    b.fill(0, 89);
    const an = run(b);
    const chronic = h >= F.chronicDays, byH = F.frequentDays > 0 && h >= F.frequentDays, byI = i >= F.impactDays;
    eq(hasCard(an, 'freq_chronic'), chronic, '頭痛' + h + '日 → 月の半分以上');
    eq(hasCard(an, 'freq_prevent'), !chronic && (byH || byI), '頭痛' + h + '日・支障' + i + '日 → 予防の相談');
    if (!chronic && (byH || byI) && hasCard(an, 'freq_prevent')) {
      eq(cardOf(an, 'freq_prevent').facts, [].concat(byH ? [put(FP.factHeadache, { period: P, n: h })] : [], byI ? [put(FP.factImpact, { period: P, n: i })] : []), '頭痛' + h + '日・支障' + i + '日 の「記録から」');
    }
    eq(an.summary.headache, h, 'まとめの頭痛日数');
  }
});

/* ============ 5b. 予防の治療の相談（支障の日数 × 薬を飲んだ日数 × 薬の種類） ============ */
group('予防の相談：支障のあった日数 × 薬を飲んだ日数 × 薬の種類', () => {
  const F = A.frequency;
  ['gepant', 'triptan', 'simple', 'combo', 'ditan', 'kampo', 'prevent', 'other'].forEach(id => {
    const c = H.classById(id);
    for (let m = 0; m <= 16; m++) for (let i = 0; i <= 4; i++) for (const extra of [0, 4]) {
      const b = builder(TODAY);
      for (let j = 0; j < m; j++) b.set(j, { p: [0, 1, 0], i: j < i ? 1 : 0, m: [[sampleName(c), '13:00', null]] });
      for (let j = 0; j < extra; j++) b.set(m + j, { p: [0, 1, 0], i: 0 });      // 薬を飲まなかった頭痛の日
      for (let j = m; j < i; j++) b.set(20 + j, { p: [0, 0, 0], i: 1 });           // 支障だけあった日（薬の日数より多いとき）
      const an = run(b);
      const level = c.countTowardMoh && m > 0 ? stateOracle(m, c.limitDays, c.cautionDays, [0, 0]) : 'ok';
      const h = m + extra, chronic = h >= CHRONIC, high = RANK[level] >= RANK.over;
      const byHeadache = F.frequentDays > 0 && h >= F.frequentDays;
      const byImpact = i >= F.impactDays, byMeds = level === 'ok' && c.acute && A.moh.manyDays > 0 && m >= A.moh.manyDays;
      const exp = !chronic && !high && (byHeadache || byImpact || byMeds);
      eq(hasCard(an, 'freq_prevent'), exp, id + ' 薬' + m + '日・支障' + i + '日・ほかの頭痛' + extra + '日 → 予防の相談');
      if (exp && hasCard(an, 'freq_prevent')) eq(cardOf(an, 'freq_prevent').facts.length, (byHeadache ? 1 : 0) + (byImpact ? 1 : 0) + (byMeds ? 1 : 0), id + ' 薬' + m + '日・支障' + i + '日 の「記録から」の行数');
    }
  });
});

/* ============ 6. がまんした日 ============ */
group('がまんした日（薬の記録なし）：痛みの強さ × 支障 × 薬を飲んだ日数 × 薬の種類', () => {
  const U = A.untreated;
  ['triptan', 'gepant', 'simple', 'kampo'].forEach(id => {
    const c = H.classById(id);
    for (let u = 0; u <= 5; u++) for (let t = 0; t <= 12; t++) for (const pain of [1, 2, 3]) for (const imp of [null, 0, 1, 2]) {
      const b = builder(TODAY);
      let k = 0;
      for (let j = 0; j < u; j++) b.set(k++, { p: [0, pain, 0], i: imp });
      for (let j = 0; j < t; j++) b.set(k++, { p: [0, 2, 0], i: 1, m: [[sampleName(c), '13:00', null]] });
      const an = run(b);
      const level = c.countTowardMoh && t > 0 ? stateOracle(t, c.limitDays, c.cautionDays, [0, 0]) : 'ok';
      const counts = pain >= U.minPain || (U.minImpact > 0 && imp != null && imp >= U.minImpact);
      const cnt = counts ? u : 0, acuteDays = c.acute ? t : 0;
      const tag = id + ' がまん' + u + '日（痛み' + pain + '・支障' + imp + '）・薬' + t + '日';
      eq(an.windows[0].untreated, cnt, tag + ' の数え方');
      eq(hasCard(an, 'untreated'), level === 'ok' && acuteDays < U.maxMedDays && cnt >= U.minDays, tag + ' のカード');
    }
  });
  /* 頭痛のない日は、支障があっても数えない。薬の記録がある日は、どの薬でも数えない */
  const b1 = builder(TODAY); for (let j = 0; j < 5; j++) b1.set(j, { p: [0, 0, 0], i: 2 });
  eq(run(b1).windows[0].untreated, 0, '頭痛のない日は数えない');
  const b2 = builder(TODAY); for (let j = 0; j < 5; j++) b2.set(j, { p: [0, 3, 0], i: 2, m: [['ナウゼリン', '', null]] });
  eq(run(b2).windows[0].untreated, 0, '薬の記録がある日は数えない');
  /* 直近の期間より前の日は数えない */
  const b3 = builder(TODAY); for (let j = 0; j < 5; j++) b3.set(P + j, { p: [0, 3, 0], i: 2 });
  ok(!hasCard(run(b3), 'untreated'), '前の期間の「がまんした日」は出さない');
});

/* ============ 7. 薬ごとの効き目 ============ */
group('薬ごとの効き目（○ △ × の回数、名前ごと、期間、名前のゆれ）', () => {
  const E = A.effect, EP = A.cards.effect_poor, EG = A.cards.effect_good, L = E.lookbackDays;
  const headP = put(EP.fact, { days: L, period: P }), headG = put(EG.fact, { days: L, period: P });
  /* (a) 1つの薬：○ △ × の回数の総当たり */
  for (let g = 0; g <= 6; g++) for (let s = 0; s <= 6; s++) for (let n = 0; n <= 6; n++) for (const unr of [0, 2]) {
    const b = builder(TODAY);
    let k = 0;
    const add = (e, cnt) => { for (let j = 0; j < cnt; j++) b.set(k++, { p: [0, 1, 0], m: [['カロナール', '13:00', e]] }); };
    add('good', g); add('some', s); add('none', n); add(null, unr);
    const an = run(b), rated = g + s + n, tag = '効き目 ○' + g + ' △' + s + ' ×' + n;
    const poor = effPoor(g, rated), good = rated >= E.minRated && !poor;
    eq(hasCard(an, 'effect_poor'), poor, tag + ' → 効きにくい');
    eq(hasCard(an, 'effect_good'), good, tag + ' → よく効く');
    if (poor && hasCard(an, 'effect_poor')) { eq(cardOf(an, 'effect_poor').facts, [headP, effLine('カロナール', rated, g)], tag + ' の「記録から」'); eq(cardOf(an, 'effect_poor').tips, EP.tips, tag + ' の「できること」'); }
    if (good && hasCard(an, 'effect_good')) eq(cardOf(an, 'effect_good').facts, [headG, effLine('カロナール', rated, g)], tag + ' の「記録から」');
    const e = an.effect.find(x => x.name === 'カロナール');
    if (rated > 0) eq(e && [e.good, e.some, e.none, e.rated], [g, s, n, rated], tag + ' の数え方'); else ok(!e, tag + ' は効き目の記録なし');
  }
  /* (b) 2つの薬：薬ごとに判定し、効きにくい薬だけを「記録から」に出す */
  const combos = [[0, 0], [1, 2], [2, 3], [1, 3], [3, 3], [3, 5], [4, 6], [2, 6]];   // [○の回数, 効き目を記録した回数]
  combos.forEach(([gA, rA]) => combos.forEach(([gB, rB]) => [false, true].forEach(sameDay => {
    const b = builder(TODAY);
    const days = Math.max(rA, rB);
    for (let j = 0; j < days; j++) {
      const mA = j < rA ? [['ロキソニン', '13:00', j < gA ? 'good' : (j % 2 ? 'some' : 'none')]] : [];
      const mB = j < rB ? [['トリプタン', '13:30', j < gB ? 'good' : 'none']] : [];
      if (sameDay) { if (mA.length || mB.length) b.set(40 - j, { p: [0, 2, 0], m: mA.concat(mB) }); }
      else { if (mA.length) b.set(80 - j, { p: [0, 2, 0], m: mA }); if (mB.length) b.set(40 - j, { p: [0, 2, 0], m: mB }); }
    }
    const an = run(b), pA = effPoor(gA, rA), pB = effPoor(gB, rB), okA = rA >= E.minRated && !pA, okB = rB >= E.minRated && !pB;
    const tag = 'ロキソニン ○' + gA + '/' + rA + '・トリプタン ○' + gB + '/' + rB + (sameDay ? '（同じ日）' : '');
    eq(hasCard(an, 'effect_poor'), pA || pB, tag + ' → 効きにくい');
    eq(hasCard(an, 'effect_good'), !(pA || pB) && (okA || okB), tag + ' → よく効く');
    if ((pA || pB) && hasCard(an, 'effect_poor')) eq(cardOf(an, 'effect_poor').facts, [headP].concat(pA ? [effLine('ロキソニン', rA, gA)] : [], pB ? [effLine('トリプタン', rB, gB)] : []), tag + ' の「記録から」');
    if (!(pA || pB) && (okA || okB) && hasCard(an, 'effect_good')) eq(cardOf(an, 'effect_good').facts, [headG].concat(okA ? [effLine('ロキソニン', rA, gA)] : [], okB ? [effLine('トリプタン', rB, gB)] : []), tag + ' の「記録から」');
  })));
  /* (c) 見る期間（直近 lookbackDays 日）の境目 */
  for (let inside = 0; inside <= 4; inside++) for (let outside = 0; outside <= 4; outside++) {
    const b = builder(TODAY);
    for (let j = 0; j < inside; j++) b.set(L - 1 - j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] });
    for (let j = 0; j < outside; j++) b.set(L + j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] });
    eq(hasCard(run(b), 'effect_poor'), inside >= E.minRated, '期間の内側' + inside + '回・外側' + outside + '回');
  }
  /* (d) 名前のゆれ（全角・半角・ひらがな・空白）は同じ薬として数え、いちばん新しい書き方で表示する */
  const b4 = builder(TODAY);
  ['ろきそにん', 'ﾛｷｿﾆﾝ', 'ロキ ソニン', 'ロキソニン'].forEach((nm, j) => b4.set(10 - j, { p: [0, 2, 0], m: [[nm, '13:00', 'none']] }));
  const an4 = run(b4);
  eq(an4.effect.length, 1, '名前のゆれをまとめる');
  eq(hasCard(an4, 'effect_poor') && cardOf(an4, 'effect_poor').facts[1], effLine('ロキソニン', 4, 0), '名前のゆれ：表示する名前と回数');
  /* (e) 吐き気の記録があるときだけ、吐き気止めの相談を2番目に足す */
  [[null, false], [5, true], [P * 3 - 1, true], [P * 3, false]].forEach(([off, expTip]) => {
    const b = builder(TODAY);
    for (let j = 0; j < 3; j++) b.set(j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] });
    if (off != null) b.set(off, { p: [0, 2, 0], sym: ['nausea'] });
    const c = cardOf(run(b), 'effect_poor');
    eq(c && c.tips, expTip ? [EP.tips[0], EP.tipNausea].concat(EP.tips.slice(1)) : EP.tips, '吐き気の記録（' + off + '日前）と吐き気止めの案内');
  });
  const b5 = builder(TODAY); for (let j = 0; j < 3; j++) b5.set(j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] }); b5.set(5, { p: [0, 0, 0], sym: ['nausea'] });
  eq(cardOf(run(b5), 'effect_poor').tips, EP.tips, '頭痛のない日の吐き気は数えない');
  /* (f) 漢方薬・吐き気止め（頭痛のときに飲む薬に入れていない種類）は、効き目の判定に入れない */
  [['五苓散', 'none'], ['ナウゼリン', 'none'], ['五苓散', 'good'], ['ナウゼリン', 'good']].forEach(([nm, e]) => {
    const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(j, { p: [0, 2, 0], m: [[nm, '13:00', e]] });
    const an = run(b);
    ok(!hasCard(an, 'effect_poor') && !hasCard(an, 'effect_good') && an.effect.length === 0, nm + ' の効き目は判定に入れない');
  });
  /* (g) 同じ日に同じ薬を何回か飲んだときは、1回ずつ数える。名前のない薬は「種類がわからない薬」と表示 */
  const b6 = builder(TODAY); b6.set(0, { p: [2, 2, 2], m: [['トリプタン', '08:00', 'none'], ['トリプタン', '12:00', 'none'], ['トリプタン', '20:00', 'some']] });
  eq(cardOf(run(b6), 'effect_poor') && cardOf(run(b6), 'effect_poor').facts[1], effLine('トリプタン', 3, 0), '同じ日の3回');
  const b7 = builder(TODAY); for (let j = 0; j < 3; j++) b7.set(j, { p: [0, 2, 0], m: [['', '13:00', 'none']] });
  eq(cardOf(run(b7), 'effect_poor') && cardOf(run(b7), 'effect_poor').facts[1], effLine(A.unknownClass.label, 3, 0), '名前のない薬');
  /* (h) 効きにくい薬があり、飲むのが遅めの日もあるときは、「記録から」に1行足す（遅めのカードは別には出さない） */
  for (let late = 0; late <= 4; late++) {
    const b = builder(TODAY);
    for (let j = 0; j < 4; j++) b.set(j, { p: [1, 0, 0], m: [['トリプタン', j < late ? '16:00' : '09:00', 'none']] });
    const an = run(b), shown = late >= A.late.minDays;
    eq(cardOf(an, 'effect_poor').facts, [headP, effLine('トリプタン', 4, 0)].concat(shown ? [put(EP.factLate, { hours: A.late.gapHours, n: late, period: P })] : []), '効きにくい＋遅め' + late + '日 の「記録から」');
    ok(!hasCard(an, 'late_intake'), '効きにくいカードがあるときは、遅めのカードを別に出さない');
  }
});

/* ============ 8. 飲むのが遅めだった日 ============ */
group('飲むのが遅めだった日（痛みの時間帯 × 飲んだ時刻）', () => {
  const toMin = t => { const m = /^(\d+):(\d+)$/.exec(t); return Number(m[1]) * 60 + Number(m[2]); };
  const slots = O.timeSlots.map(s => s.id);
  const pains = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [2, 2, 0], [0, 3, 3], [1, 0, 2]];
  pains.forEach(p => { for (let hr = 0; hr < 24; hr++) for (const mm of ['00', '59']) for (const cnt of [1, 2, 3]) {
    const b = builder(TODAY), time = pad2(hr) + ':' + mm;
    for (let j = 0; j < cnt; j++) b.set(j, { p, m: [['カロナール', time, null], ['カロナール', '23:59', null]] });
    const an = run(b);
    const first = slots[p.findIndex(v => v >= 1)], end = A.late.slotEnd[first];
    const late = !!end && toMin(time) >= toMin(end) + A.late.gapHours * 60;
    eq(an.windows[0].lateDays, late ? cnt : 0, '痛み' + p.join('') + ' 服用' + time + ' ×' + cnt + ' の遅めの日数');
    eq(hasCard(an, 'late_intake'), late && cnt >= A.late.minDays, '痛み' + p.join('') + ' 服用' + time + ' ×' + cnt + ' のカード');
  } });
  /* 時刻の記録がない薬は、遅めとは数えない */
  const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(j, { p: [2, 2, 2], m: [['カロナール', '', null]] });
  eq(run(b).windows[0].lateDays, 0, '時刻なしは数えない');
  /* 漢方薬・吐き気止めの時刻は見ない（頭痛のときに飲む薬の、その日はじめての時刻を見る） */
  const bk = builder(TODAY); for (let j = 0; j < 5; j++) bk.set(j, { p: [2, 2, 2], m: [['五苓散', '21:00', null]] });
  eq(run(bk).windows[0].lateDays, 0, '漢方薬の時刻は見ない');
  const bn = builder(TODAY); for (let j = 0; j < 5; j++) bn.set(j, { p: [2, 2, 2], m: [['ナウゼリン', '08:00', null], ['トリプタン', '16:00', null]] });
  eq(run(bn).windows[0].lateDays, 5, '吐き気止めを先に飲んでいても、頭痛薬の時刻で見る');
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
    if (exp && hasCard(an, 'mens')) eq(cardOf(an, 'mens').facts, [put(A.cards.mens.fact, { cycles: recent.length, hits, before: c.daysBefore, until: c.daysAfterStart + 1, period: P })], '生理のカードの「記録から」 ' + cyc + '/' + mask + '/' + shift);
  }
});

/* ============ 11b. 生理の始まりの見つけ方 ============ */
group('生理の始まりの見つけ方（周期の長さ × しるしの日数 × 途中の出血 × 付け忘れ）', () => {
  const c = A.mens, MIN = c.minCycleDays, N = 4, BASE = 5;
  const key = k => addDays(TODAY, -k);
  const firstDays = L => Array.from({ length: N }, (_, i) => BASE + (N - 1 - i) * L);            // 古い順。何日前に始まったか
  const mark = (b, k) => { const kk = key(k); if (b.days[kk]) b.days[kk].menstruation = true; else b.set(k, { mens: true }); };
  const build = (L, D, extra) => {                                                                // D＝しるしを付ける日数
    const b = builder(TODAY);
    firstDays(L).forEach(s => { for (let d = 0; d < D; d++) mark(b, s - d); if (extra) extra(b, s); });
    return b;
  };
  const starts = b => H.mensStarts(b.days, TODAY);
  ok(MIN >= 2, 'minCycleDays が小さすぎます');
  /* (1) きちんと付けた記録：周期が minCycleDays 日以上なら、始まりはそのまま見つかる */
  [MIN, 24, 28, 35, 40].forEach(L => [1, 3, 5, 7].forEach(D => {
    eq(starts(build(L, D)), firstDays(L).map(key), '周期' + L + '日・' + D + '日間');
    /* (2) 途中の出血（始まりから s 日後に1日だけ）：minCycleDays 日たっていなければ、別の回に数えない */
    for (let s = D + 1; s < Math.min(MIN, L - 1); s++) eq(starts(build(L, D, (b, st) => mark(b, st - s))), firstDays(L).map(key), '周期' + L + '日・' + D + '日間＋' + s + '日後の出血');
    /* (3) 途中の1日を付け忘れても、1回と数える */
    if (D >= 3) for (let miss = 1; miss < D - 1; miss++) {
      const b = builder(TODAY);
      firstDays(L).forEach(s => { for (let d = 0; d < D; d++) if (d !== miss) mark(b, s - d); });
      eq(starts(b), firstDays(L).map(key), '周期' + L + '日・' + D + '日間（' + (miss + 1) + '日目を付け忘れ）');
    }
    /* 頭痛の記録が入っていても同じ */
    const b2 = build(L, D); b2.fill(0, BASE + N * L);
    eq(starts(b2), firstDays(L).map(key), '周期' + L + '日・' + D + '日間（毎日の記録あり）');
  }));
  /* (4) minCycleDays より短い間隔：近すぎる回は飛ばし、十分あいた回から数えなおす */
  [7, 10, 14, 18, MIN - 1].forEach(L => {
    const step = Math.ceil(MIN / L), all = firstDays(L);
    eq(starts(build(L, 2)), all.filter((_, i) => i % step === 0).map(key), '間隔' + L + '日（' + step + '回に1回を始まりとする）');
  });
  /* (5) ずっとしるしが続いているときは、最初の1日だけ */
  { const b = builder(TODAY); for (let k = 0; k < 60; k++) mark(b, k); eq(starts(b), [key(59)], '60日間ずっとしるし'); }
  /* (6) 今日よりあとの日付のしるしは見ない／しるしがなければ空 */
  { const b = build(28, 3); mark(b, -3); mark(b, -40); eq(starts(b), firstDays(28).map(key), '先の日付のしるしは見ない'); }
  eq(starts(builder(TODAY).fill(0, 100)), [], 'しるしなし');
  /* (7) 分析に使うのは、期間の中で始まった新しい3回まで */
  [24, 28, 35].forEach(L => {
    const an = run(build(L, 5).fill(0, 200));
    eq(an.mens.starts, firstDays(L).filter(k => k <= c.lookbackDays - 1).slice(-3).map(key), '周期' + L + '日：分析に使う回');
  });
  /* (8) 途中の出血があっても、「生理の前後」の重なりは本当の始まりで数える */
  for (let s = 8; s < MIN; s++) {
    const b = build(28, 5, (bb, st) => { mark(bb, st - s); bb.days[key(st - s)].pain = { am: 0, pm: 2, night: 0 }; });   // 途中の出血の日に頭痛
    b.fill(0, 200);
    const an = run(b);
    eq([an.mens.cycles, an.mens.hits], [3, 0], '途中の出血（' + s + '日後）の日の頭痛は、生理の前後に数えない');
    ok(!hasCard(an, 'mens'), '途中の出血（' + s + '日後）だけでは生理のカードを出さない');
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
group('午前から始まる頭痛（新しく始まった日だけを数える）', () => {
  const M = A.morning, L = M.lookbackDays, MC = A.cards.morning;
  for (let a = 0; a <= 9; a++) for (let o = 0; o <= 6; o++) for (const cont of [0, 3]) {
    const b = builder(TODAY);
    let k = 0;                                                                         // 1日おきに置く（前の日は記録なし）
    for (let j = 0; j < a; j++) { b.set(k, { p: [1, j % 2, 0] }); k += 2; }             // 午前から始まった日
    for (let j = 0; j < o; j++) { b.set(k, { p: [0, j % 2 ? 1 : 0, j % 2 ? 0 : 1] }); k += 2; }   // 午後・夜から始まった日
    for (let j = 0; j < cont; j++) { b.set(k + 1, { p: [0, 0, 2] }); b.set(k, { p: [2, 1, 0] }); k += 3; }   // 前の日の夜から続いている日（午前から痛いが、数えない）
    const an = run(b), onset = a + o + cont, exp = a >= M.minDays && onset > 0 && a / onset >= M.ratio;
    const tag = '午前から' + a + '日 / そのほか' + o + '日 / 前の夜から続き' + cont + '日';
    eq([an.morning.onset, an.morning.am], [onset, a], tag + ' の数え方');
    eq(hasCard(an, 'morning'), exp, tag + ' のカード');
    if (exp && hasCard(an, 'morning')) eq(cardOf(an, 'morning').facts, [put(MC.fact, { days: L, hd: onset, n: a, period: P })], tag + ' の「記録から」');
  }
  /* 前の日の記録の形：夜が「なし」または空欄なら新しい頭痛、夜に痛みがあれば続き */
  [[0, true], [null, true], [1, false], [3, false]].forEach(([night, counted]) => {
    const b = builder(TODAY); b.set(1, { p: [0, 0, night] }); b.set(0, { p: [1, 0, 0] });
    eq(run(b).morning.am, counted ? 1 : 0, '前の日の夜＝' + night + ' のとき');
  });
  /* 見る期間の境目 */
  for (let inside = 0; inside <= 6; inside++) {
    const b = builder(TODAY);
    for (let j = 0; j < inside; j++) b.set(L - 1 - j * 2, { p: [1, 0, 0] });
    for (let j = 0; j < 6; j++) b.set(L + 1 + j * 2, { p: [1, 0, 0] });
    eq(run(b).morning.am, inside, '期間の内側' + inside + '日（外側の6日は数えない）');
  }
});

/* ============ 14. 痛み方・症状 ============ */
group('頭痛のときの過ごし方（痛み方 × 症状 × 強さ）', () => {
  const AT = A.attack;
  const types = [null, 'throb', 'tight', 'other'], syms = [[], ['nausea'], ['photo'], ['phono'], ['aura'], ['dizzy'], ['nausea', 'photo', 'phono']];
  types.forEach(t => syms.forEach(sy => [1, 2, 3].forEach(pain => { for (let n = 0; n <= 4; n++) {
    const b = builder(TODAY);
    for (let j = 0; j < n; j++) b.set(j * 2, { p: [0, pain, 0], type: t, sym: sy });
    const an = run(b);
    const sign = sy.some(s => ['nausea', 'photo', 'phono', 'aura'].indexOf(s) >= 0);
    const mig = sign || (t === 'throb' && pain >= AT.throbMinPain);
    const tth = !mig && t === 'tight' && pain <= AT.tightMaxPain;
    const tag = '痛み方' + t + ' 症状' + sy.join('+') + ' 強さ' + pain + ' ×' + n;
    eq(hasCard(an, 'attack_migraine_like'), mig && n >= AT.minDays, tag + ' 休むほう');
    eq(hasCard(an, 'attack_tension_like'), tth && n >= AT.minDays, tag + ' ほぐすほう');
    eq(hasCard(an, 'aura_note'), sy.indexOf('aura') >= 0 && n >= 1, tag + ' 前兆');
  } })));
  const AU = A.cards.aura_note;
  [[null, null, false], ['トリプタン', 3, true], ['イミグラン', P * 3 - 1, true], ['トリプタン', P * 3, false], ['カロナール', 3, false], ['レイボー', 3, false]].forEach(([nm, off, expTip]) => {
    const b = builder(TODAY);
    b.set(0, { p: [0, 2, 0], sym: ['aura'] });
    if (nm) b.set(off, { p: [0, 2, 0], m: [[nm, '13:00', null]] });
    eq(cardOf(run(b), 'aura_note').tips, expTip ? AU.tips.concat(AU.tipsTriptan) : AU.tips, '前兆のカード：' + nm + '（' + off + '日前）のとき');
  });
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
  const seen = {}, covered = {};
  EX.list.forEach(e => {
    ok(!seen[e.id], '例のidが重複しています: ' + e.id); seen[e.id] = 1;
    ok(e.title && e.note && Array.isArray(e.expect), '例の説明が足りません: ' + e.id);
    e.expect.forEach(id => { covered[id] = 1; });
    dates.forEach(t => {
      const an = H.analyze(e.build(t).days, t, { showMenstruation: true });
      eq(ids(an).slice().sort(), e.expect.slice().sort(), '例「' + e.title + '」（' + t + '）に出るアドバイス');
      an.cards.forEach(c => checkMeta(c, '例「' + e.title + '」'));
    });
  });
  /* どのカードも、少なくとも1つの例で確かめていること（きっかけは代表で確認） */
  Object.keys(SPEC).forEach(id => ok(!!covered[id], 'どの例にも出てこないカードがあります（例を足してください）: ' + id));
  ok(Object.keys(covered).some(id => id.indexOf('trigger_') === 0), 'きっかけのカードが出る例がありません');
});

/* ============ 17. でたらめな記録でもこわれないこと ============ */
group('でたらめな記録 3,000通り（こわれない・文が正しい・日数が増えると注意が下がらない）', () => {
  let seed = 12345;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const names = ['トリプタン', '市販薬', 'ロキソニン', 'カロナール', 'イブ', 'レイボー', 'ナルティーク', '五苓散', 'ナウゼリン', 'ミグシス', 'なぞの薬', ''];
  const validLevels = ['alert', 'caution', 'info', 'good'], validGroups = ['priority', 'good', 'pattern'];
  /* 別計算用：名前ごとの「頭痛のときに飲む薬か」（ここに書いた名前は、そろえても別々の名前になる） */
  const ACUTE = { 'トリプタン': true, '市販薬': true, 'ロキソニン': true, 'カロナール': true, 'イブ': true, 'レイボー': true, 'ナルティーク': true, '五苓散': false, 'ナウゼリン': false, 'ミグシス': false, 'なぞの薬': true, '': true };
  const U = A.untreated, F = A.frequency, E = A.effect;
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
      checkMeta(c, 'でたらめな記録');
      [c.title].concat(c.facts, c.tips).forEach(s => ok(typeof s === 'string' && s.length > 0 && !/[{}]|undefined|NaN|null/.test(s), 'カードの文が不正です: ' + c.id + ' / ' + s));
    });
    ok(mohCards(an).length <= 1, '薬の日数のカードが2つ以上出ています');
    eq(an.moh.level, levelOracle(b.days, TODAY), '薬の日数の段階（別計算）');
    eq(mohCards(an), mohCardOracle(an.moh.level, an.summary.headache), '薬の日数の段階とカードの対応');
    ok(!(hasCard(an, 'moh_criteria') && hasCard(an, 'freq_chronic')), '「基準に当てはまる可能性」と「月の半分以上」が同時に出ています');
    eq(hasCard(an, 'freq_chronic') || hasCard(an, 'moh_criteria'), an.summary.headache >= CHRONIC, '頭痛が月の半分以上のときの案内');
    ok(!(hasCard(an, 'freq_chronic') && hasCard(an, 'freq_prevent')), '「月の半分以上」と「予防の相談」が同時に出ています');
    ok(!(hasCard(an, 'trend_up') && hasCard(an, 'trend_down')), '「増えた」と「減った」が同時に出ています');
    ok(!(hasCard(an, 'untreated') && an.moh.level !== 'ok'), '薬の日数に注意が出ているのに「がまんしない」が出ています');
    ok(!(hasCard(an, 'no_headache') && an.summary.headache > 0), '頭痛があるのに「頭痛なし」が出ています');
    ok(!(hasCard(an, 'effect_poor') && (hasCard(an, 'effect_good') || hasCard(an, 'late_intake'))), '「効きにくい」と「よく効く」「遅め」が同時に出ています');
    /* 別計算：直近の期間の数字 */
    let hd0 = 0, imp0 = 0, unt0 = 0, acute0 = 0;
    for (let k = 0; k < P; k++) {
      const d = b.days[addDays(TODAY, -k)]; if (!d) continue;
      const mx = Math.max(d.pain.am, d.pain.pm, d.pain.night), isHd = mx >= 1;
      if (isHd) hd0++;
      if (d.impact != null && d.impact >= 1) imp0++;
      if (d.meds.some(m => ACUTE[m.name])) acute0++;
      if (!d.meds.length && isHd && (mx >= U.minPain || (U.minImpact > 0 && d.impact != null && d.impact >= U.minImpact))) unt0++;
    }
    eq([an.summary.headache, an.windows[0].impactAny, an.windows[0].untreated, an.summary.medDays], [hd0, imp0, unt0, acute0], '直近の期間の数字（頭痛・支障・がまん・頭痛薬の日数）');
    const lv = an.moh.level, chronic = hd0 >= F.chronicDays;
    eq(hasCard(an, 'untreated'), lv === 'ok' && acute0 < U.maxMedDays && unt0 >= U.minDays, '「がまんした日」のカード（別計算）');
    eq(hasCard(an, 'freq_prevent'), !chronic && RANK[lv] < RANK.over && ((F.frequentDays > 0 && hd0 >= F.frequentDays) || imp0 >= F.impactDays || (lv === 'ok' && A.moh.manyDays > 0 && acute0 >= A.moh.manyDays)), '「予防の相談」のカード（別計算）');
    /* 別計算：薬ごとの効き目 */
    const cnt = {};
    for (let k = 0; k < E.lookbackDays; k++) {
      const d = b.days[addDays(TODAY, -k)]; if (!d) continue;
      d.meds.forEach(m => { if (!m.effect || !ACUTE[m.name]) return; const c = cnt[m.name] || (cnt[m.name] = { g: 0, r: 0 }); c.r++; if (m.effect === 'good') c.g++; });
    }
    const anyPoor = Object.keys(cnt).some(nm => effPoor(cnt[nm].g, cnt[nm].r)), anyEnough = Object.keys(cnt).some(nm => cnt[nm].r >= E.minRated);
    eq([hasCard(an, 'effect_poor'), hasCard(an, 'effect_good')], [anyPoor, !anyPoor && anyEnough], '効き目のカード（別計算）');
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
  all.forEach(c => checkMeta(c, '確認用の表示'));
  eq(got.length, new Set(got).size, '確認用の表示に同じカードが2回出ていない');
});

/* ---- 結果 ---- */
console.log('アドバイスの判定テスト');
groups.forEach(g => console.log('  ' + (g[2] ? '×' : '○') + ' ' + g[0] + '：' + g[1].toLocaleString() + '件' + (g[2] ? '（うち不一致 ' + g[2] + '件）' : '')));
console.log('合計 ' + total.toLocaleString() + '件、不一致 ' + failed + '件');
if (failed) { console.log('\n不一致の内容（先頭' + fails.length + '件）:'); fails.forEach(f => console.log(' - ' + f)); process.exit(1); }
