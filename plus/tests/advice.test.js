/* =====================================================================================
   アドバイスの表示ルールのテスト（総当たり＋見本の例＋別計算との突き合わせ）
   使い方：  node plus/tests/advice.test.js
   ・plus/index.html の中の「設定」「アドバイスの計算」「見本の例」の3つのブロックだけを読み込んで実行します。
   ・期待値は、このファイルの中で設定の数字（CONFIG.advice）から別に計算しています。
     院長が基準の数字を変えても、テストはその数字に合わせて確認します。
   ・最後に、時刻の決まり（日本、夏時間のある地域）を変えて、同じテストをもう一度実行します。
   ・確認用の指定：FUZZ_N＝でたらめな記録の件数（初期値3000）、HD_NO_TZ=1＝時刻の決まりを変えた実行をしない、
     HD_HTML＝読み込むファイル（初期値は plus/index.html）、HD_BAIL=1＝最初の不一致で止める
   ===================================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(process.env.HD_HTML || path.join(__dirname, '..', 'index.html'), 'utf8');
function block(re, name) { const m = html.match(re); if (!m) throw new Error('ブロックが見つかりません: ' + name); return m[1]; }
const ctx = vm.createContext({ console });
vm.runInContext(block(/<script>\s*(\/\*[\s\S]*?const CONFIG = \{[\s\S]*?)<\/script>/, '設定'), ctx);
vm.runInContext(block(/<script id="advice-engine">([\s\S]*?)<\/script>/, '計算'), ctx);
vm.runInContext(block(/<script id="advice-examples">([\s\S]*?)<\/script>/, '見本の例'), ctx);
const CONFIG = vm.runInContext('CONFIG', ctx), H = ctx.HDAdvice, EX = ctx.HDExamples;
const A = CONFIG.advice, O = CONFIG.options, P = A.periodDays;
const FUZZ_N = Number(process.env.FUZZ_N) || 3000;

let total = 0, failed = 0; const fails = []; const groups = [];
const BAIL = !!process.env.HD_BAIL;   // HD_BAIL=1＝最初の不一致で止める（テストの抜けを探す検査で使う）
function ok(cond, msg) {
  total++;
  if (cond) return;
  failed++; if (fails.length < 40) fails.push(String(msg).slice(0, 900));
  if (BAIL) { console.log('× ' + String(msg).slice(0, 300)); process.exit(1); }
}
function eq(a, b, msg) { const x = JSON.stringify(a), y = JSON.stringify(b); ok(x === y, msg + '  期待=' + y + ' 実際=' + x); }
function group(name, fn) { const t0 = total, f0 = failed, c0 = Date.now(); fn(); groups.push([name, total - t0, failed - f0, Date.now() - c0]); }

/* ---- 道具 ---- */
const TODAY = '2026-12-03';
const pad2 = n => (n < 10 ? '0' : '') + n;
/* 日付の計算は、計算部分とは別の書き方で行う（日付の部品から、通し番号を足し算と割り算だけで求める。Date は使わない） */
function toNum(s) {
  const p = s.split('-'); let y = Number(p[0]); const m = Number(p[1]), d = Number(p[2]);
  if (m <= 2) y -= 1;
  const era = Math.floor(y / 400), yoe = y - era * 400, doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  return era * 146097 + yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy - 719468;
}
function fromNum(n) {
  const z = n + 719468, era = Math.floor(z / 146097), doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100)), mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1, m = mp + (mp < 10 ? 3 : -9), y = yoe + era * 400 + (m <= 2 ? 1 : 0);
  return y + '-' + pad2(m) + '-' + pad2(d);
}
function addDays(s, n) { return fromNum(toNum(s) + n); }
function dowOf(s) { return (((toNum(s) + 4) % 7) + 7) % 7; }                        // 1970年1月1日は木曜日（4）
function diffDays(a, b) { return toNum(b) - toNum(a); }
/* 記録を組み立てる道具。off＝何日前か。p＝[午前, 午後, 夜] の痛み（null は「入力なし」）、i＝支障（省略は0、null は「入力なし」） */
function builder(today) {
  const days = {};
  const b = {
    days,
    set(off, o) {
      o = o || {}; const p = o.p || [0, 0, 0];
      days[addDays(today, -off)] = { pain: { am: p[0], pm: p[1], night: p[2] }, impact: o.i === undefined ? 0 : o.i,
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
const cardOf = (an, id) => an.cards.find(c => c.id === id);
const run = (b, opts, today) => H.analyze(b.days, today || TODAY, opts || {});
const classes = A.medClasses.concat([A.unknownClass]);
const clsOf = id => classes.find(c => c.id === id);
const sampleName = c => (c.keywords && c.keywords[0]) || 'なぞの薬';
const need = A.moh.sustainedWindows, CHRONIC = A.frequency.chronicDays, MONTHS = Math.round(need * P / 30);
const SLOTS = O.timeSlots.map(s => s.id);
const TOP = Math.max.apply(null, O.painLevels.map(l => l.value));
const RANK = { ok: 0, approach: 1, over: 2, sustained: 3 };
const maxState = list => list.reduce((a, b) => (RANK[b] > RANK[a] ? b : a), 'ok');
const base3 = (d, limit, caution) => (!(limit > 0) ? 'ok' : d >= limit ? 'over' : (caution > 0 && d >= caution ? 'approach' : 'ok'));
function stateOracle(d0, limit, caution, prev) {   // prev＝前の期間の日数の並び
  if (!(limit > 0)) return 'ok';
  if (d0 >= limit) return (need > 1 && prev.length >= need - 1 && prev.slice(0, need - 1).every(d => d >= limit)) ? 'sustained' : 'over';
  if (caution > 0 && d0 >= caution) return 'approach';
  return 'ok';
}
/* 薬の日数の段階と、直近の頭痛の日数から、出るはずの薬のカード */
const mohCardOracle = (level, headacheDays) => level === 'ok' ? [] : (level === 'sustained' && headacheDays >= CHRONIC ? ['moh_criteria'] : ['moh_' + level]);
const mohCards = an => ids(an).filter(x => x.indexOf('moh_') === 0);
const put = (tpl, vars) => String(tpl).replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : vars[k]));   // 文面の置き換え（計算部分とは別に実装）
const pv = vars => Object.assign({ period: P }, vars || {});
const hm = t => { const m = /^(\d\d?):(\d\d)$/.exec(t || ''); return m && Number(m[1]) <= 23 && Number(m[2]) <= 59 ? Number(m[1]) * 60 + Number(m[2]) : null; };
const maxPain = d => { const v = SLOTS.map(s => (d.pain ? d.pain[s] : null)).filter(x => x != null); return v.length ? Math.max.apply(null, v) : null; };
const isHd = d => { const mx = maxPain(d); return mx != null && mx >= 1; };
/* 設定を一時的に書き換えて確かめる（終わったら元に戻す） */
function withConfig(obj, patch, fn) {
  const keep = {};
  Object.keys(patch).forEach(k => { keep[k] = obj[k]; obj[k] = patch[k]; });
  try { fn(); } finally { Object.keys(keep).forEach(k => { obj[k] = keep[k]; }); }
}
/* テストで使う薬の名前と種類の対応（計算部分を使わず、ここに直接書く。1つの名前に2つの薬を書いた例もふくむ） */
const CLS = new Map([
  ['トリプタン', ['triptan']], ['市販薬', ['combo']], ['ロキソニン', ['simple']], ['カロナール', ['simple']], ['イブ', ['combo']], ['レイボー', ['ditan']], ['ナルティーク', ['gepant']],
  ['五苓散', ['kampo']], ['ナウゼリン', ['antiemetic']], ['ミグシス', ['prevent']], ['なぞの薬', ['other']], ['', ['other']],
  ['イブとロキソニン', ['combo', 'simple']], ['ロキソニン、ナウゼリン', ['simple', 'antiemetic']], ['プリンペラン ロキソニン', ['antiemetic', 'simple']], ['ナウゼリン、胃薬', ['antiemetic', 'other']],
  ['レイボー ロキソニン', ['ditan', 'simple']], ['トリプタン・カロナール', ['triptan', 'simple']],
  ['constructor', ['other']], ['__proto__', ['other']],
]);
const clsNames = name => CLS.get(name) || Array.from(H.classifyAll(name));
const acuteName = name => clsNames(name).some(id => clsOf(id).acute);
/* カードごとの「置き場所」と「重要度」の決まり（設計どおりかを確かめる表） */
const SPEC = {
  few_records: ['priority', 'info'], pain_missing: ['priority', 'info'], moh_criteria: ['priority', 'alert'], freq_chronic: ['priority', 'alert'], moh_sustained: ['priority', 'alert'],
  moh_over: ['priority', 'caution'], moh_approach: ['priority', 'caution'], severe_long: ['priority', 'alert'], freq_prevent: ['priority', 'info'], untreated: ['priority', 'caution'],
  effect_poor: ['priority', 'caution'], late_intake: ['priority', 'info'], trend_up: ['priority', 'caution'], aura_note: ['priority', 'info'],
  trend_down: ['good', 'good'], effect_good: ['good', 'good'], no_headache: ['good', 'good'],
  mens: ['pattern', 'info'], weekend: ['pattern', 'info'], morning: ['pattern', 'info'], attack_migraine_like: ['pattern', 'info'], attack_tension_like: ['pattern', 'info'],
};
const specOf = id => (id.indexOf('trigger_') === 0 ? ['pattern', 'info'] : SPEC[id]);
function checkMeta(c, where) {
  const sp = specOf(c.id);
  ok(!!sp, where + '：テストが知らないカードです: ' + c.id);
  if (sp) eq([c.group, c.level], sp, where + '：「' + c.id + '」の置き場所と重要度');
}
/* 薬ごとの効き目の目安（別計算）：記録が minRated 回以上あり、「よく効いた」が okDen 回中 okNum 回に満たない */
const effPoor = (good, rated) => rated >= A.effect.minRated && good * A.effect.okDen < rated * A.effect.okNum;
const effLine = (name, rated, good) => put(A.text.effItem, { name, rated, good });
/* 「十分に効いていない薬」の「できること」（別計算） */
const effTips = (mohNotOk, nausea) => { const E = A.cards.effect_poor; return [mohNotOk ? E.tipOveruse : E.tips[0]].concat(nausea ? [E.tipNausea] : [], E.tips.slice(1)); };
/* 二項分布の上側の確率（テスト用に、計算部分とは別の書き方で実装：組み合わせの数から直接） */
function tailOracle(k, n, p) {
  if (k <= 0) return 1; if (k > n) return 0;
  let sum = 0;
  for (let i = k; i <= n; i++) { let c = 1; for (let j = 0; j < i; j++) c = c * (n - j) / (j + 1); sum += c * Math.pow(p, i) * Math.pow(1 - p, n - i); }
  return Math.min(1, sum);
}

/* ---- 別計算（計算部分とは別の書き方で、数字と、出るはずのカードを作る） ---- */
function metricsOracle(days, today, w) {      // w＝0（直近）、1（その前）、2（さらに前）…
  const m = { rec: 0, painIn: 0, hd: 0, imp: 0, acute: 0, unt: 0, noPain: 0, late: 0, aura: 0, nausea: 0, mig: 0, tth: 0, cls: {}, names: {}, used: [], counted: 0, trig: {} };
  const lateMin = Math.max(1, A.late.minPain || 1), U = A.untreated;
  for (let k = w * P; k < (w + 1) * P; k++) {
    const d = days[addDays(today, -k)]; if (!d) continue;
    m.rec++;
    const mx = maxPain(d), hd = mx != null && mx >= 1;
    if (mx != null) m.painIn++;
    if (hd) m.hd++;
    if (d.impact != null && d.impact >= 1) m.imp++;
    if (d.symptoms.indexOf('aura') >= 0) m.aura++;
    const dayCls = new Set(); d.meds.forEach(x => clsNames(x.name).forEach(id => dayCls.add(id)));
    dayCls.forEach(id => { m.cls[id] = (m.cls[id] || 0) + 1; });
    const cnt = Array.from(dayCls).filter(id => clsOf(id).countTowardMoh);
    cnt.forEach(id => { if (m.used.indexOf(id) < 0) m.used.push(id); });
    if (cnt.length) m.counted++;
    const acuteMeds = d.meds.filter(x => acuteName(x.name));
    if (acuteMeds.length) {
      m.acute++;
      if (mx == null) m.noPain++;
      const times = acuteMeds.map(x => hm(x.time));
      if (times.every(t => t != null)) {
        const slot = SLOTS.find(s => d.pain[s] != null && d.pain[s] >= lateMin), end = slot ? hm(A.late.slotEnd[slot]) : null;
        if (end != null && Math.min.apply(null, times) >= end + A.late.gapHours * 60) m.late++;
      }
    }
    if (!d.meds.length && hd && ((U.minPain > 0 && mx >= U.minPain) || (U.minImpact > 0 && d.impact != null && d.impact >= U.minImpact))) m.unt++;
    if (hd) {
      d.triggers.forEach(t => { m.trig[t] = (m.trig[t] || 0) + 1; });
      const sign = ['nausea', 'photo', 'phono', 'aura'].some(s => d.symptoms.indexOf(s) >= 0);
      if (sign || (d.painType === 'throb' && mx >= A.attack.throbMinPain)) m.mig++;
      else if (d.painType === 'tight' && mx <= A.attack.tightMaxPain) m.tth++;
      if (d.symptoms.indexOf('nausea') >= 0) m.nausea++;
    }
  }
  /* 種類ごとの、記録した名前（古い日から順に、はじめて出てきた順） */
  for (let k = (w + 1) * P - 1; k >= w * P; k--) {
    const d = days[addDays(today, -k)]; if (!d) continue;
    d.meds.forEach(x => clsNames(x.name).forEach(id => { const a = m.names[id] || (m.names[id] = []); if (a.indexOf(x.name) < 0) a.push(x.name); }));
  }
  return m;
}
function allMetrics(days, today) { const M = []; for (let w = 0; w < Math.max(3, need); w++) M.push(metricsOracle(days, today, w)); return M; }
/* カードの「記録から」で、日数の行の次に出す「記録した名前」の行（別計算）。
   空の名前と、種類の名前そのままの名前は出さない（テストで使う名前は、文字がそのまま同じかどうかで見分けられる） */
const nameLine = (names, c) => { const nm = names.filter(n => n !== '' && n !== c.label); return nm.length && A.text.medTableNames ? [put(A.text.medTableNames, { names: nm.join('、') })] : []; };
/* その期間だけを見て「目安以上」か */
const winOver = m => classes.some(c => c.countTowardMoh && c.limitDays > 0 && (m.cls[c.id] || 0) >= c.limitDays)
  || (m.used.length >= 2 && A.moh.multiLimitDays > 0 && m.counted >= A.moh.multiLimitDays);
function mohOracle(M) {
  const items = classes.filter(c => (M[0].cls[c.id] || 0) > 0).map(c => ({ id: c.id, c, days: M[0].cls[c.id], state: c.countTowardMoh ? base3(M[0].cls[c.id], c.limitDays, c.cautionDays) : 'ok' }));
  const anyOver = items.some(it => it.state === 'over');
  const multi = { days: M[0].counted, classes: M[0].used.length, state: M[0].used.length >= 2 && !anyOver ? base3(M[0].counted, A.moh.multiLimitDays, A.moh.multiCautionDays) : 'ok' };
  let level = maxState(items.map(it => it.state).concat([multi.state]));
  if (level === 'over' && need > 1 && M.slice(1, need).length === need - 1 && M.slice(1, need).every(winOver)) level = 'sustained';
  const lines = [];
  items.filter(it => it.state !== 'ok').forEach(it => {
    lines.push(put(A.text.mohItem, { label: it.c.label, days: it.days, limit: it.c.limitDays, max: it.c.limitDays - 1 }));
    lines.push.apply(lines, nameLine(M[0].names[it.id] || [], it.c));
  });
  if (multi.state !== 'ok') {
    lines.push(put(A.text.mohMulti, { days: multi.days, limit: A.moh.multiLimitDays, max: A.moh.multiLimitDays - 1 }));
    if (A.text.mohMultiNote && items.some(it => it.c.acute && !it.c.countTowardMoh)) lines.push(A.text.mohMultiNote);
  }
  if (level === 'sustained') lines.push(put(A.text.mohSustained, { months: MONTHS }));
  /* 表の印：種類の行は、その種類だけで need 個の期間すべて目安以上のときに「続く」。合わせた日数の行は、「続いている」ときに目安以上なら「続く」 */
  const rowTag = it => (level === 'sustained' && it.state === 'over' && M.slice(1, need).every(m => (m.cls[it.id] || 0) >= it.c.limitDays) ? 'sustained' : it.state);
  const multiTag = level === 'sustained' && multi.state === 'over' ? 'sustained' : multi.state;
  return { level, lines, items: items.map(it => [it.id, it.days, rowTag(it)]), names: items.map(it => M[0].names[it.id] || []), multi: [multi.days, multi.classes, multiTag] };
}
const levelOracle = (days, today) => mohOracle(allMetrics(days, today)).level;
function effectOracle(days, today) {
  const E = A.effect, cnt = new Map();
  for (let k = E.lookbackDays - 1; k >= 0; k--) {                                    // 古い日から順に
    const d = days[addDays(today, -k)]; if (!d) continue;
    d.meds.forEach(x => {
      if (['good', 'some', 'none'].indexOf(x.effect) < 0 || !acuteName(x.name)) return;
      if (!cnt.has(x.name)) cnt.set(x.name, { name: x.name || A.unknownClass.label, g: 0, s: 0, n: 0 });
      const c = cnt.get(x.name); c[x.effect === 'good' ? 'g' : x.effect === 'some' ? 's' : 'n']++;
    });
  }
  const list = Array.from(cnt.values()).map(c => Object.assign(c, { r: c.g + c.s + c.n }));
  return { list, poor: list.filter(c => effPoor(c.g, c.r)), good: list.filter(c => c.r >= E.minRated && !effPoor(c.g, c.r)) };
}
function startsOracle(days, today) {
  const out = [];
  Object.keys(days).filter(k => k <= today && days[k] && days[k].menstruation === true).sort().forEach(k => {
    const prev = days[addDays(k, -1)];
    if (prev && prev.menstruation === true) return;
    if (out.length && diffDays(out[out.length - 1], k) < A.mens.minCycleDays) return;
    out.push(k);
  });
  return out;
}
function mensOracle(days, today) {
  const c = A.mens, from = addDays(today, -(c.lookbackDays - 1));
  const hdOn = k => !!days[k] && isHd(days[k]);
  const list = startsOracle(days, today).filter(s => s >= from).map(s => {
    const keys = [];
    for (let j = -c.daysBefore; j <= c.daysAfterStart; j++) { const k = addDays(s, j); if (k <= today && days[k]) keys.push(k); }
    return { s, keys, hit: keys.some(hdOn), done: addDays(s, c.daysAfterStart) <= today };
  });
  const recent = list.filter(r => r.done || r.hit).slice(-3), inWin = new Set();
  recent.forEach(r => r.keys.forEach(k => inWin.add(k)));
  let allRec = 0, allHead = 0, inDays = 0, inHead = 0;
  for (let k = addDays(from, -c.daysBefore); k <= today; k = addDays(k, 1)) {
    if (!days[k]) continue;
    allRec++; if (hdOn(k)) allHead++;
    if (inWin.has(k)) { inDays++; if (hdOn(k)) inHead++; }
  }
  const r = { cycles: recent.filter(x => x.keys.length).length, hits: recent.filter(x => x.hit).length, starts: recent.map(x => x.s), p: allRec ? tailOracle(inHead, allHead, inDays / allRec) : 1 };
  r.show = r.cycles >= c.minCycles && r.hits >= c.minHits && r.p <= c.alpha;
  return r;
}
function weekendOracle(days, today) {
  const c = A.weekend, r = { wr: 0, wh: 0, dr: 0, dh: 0 };
  for (let k = 0; k < c.lookbackDays; k++) {
    const key = addDays(today, -k), d = days[key]; if (!d) continue;
    if ([0, 6].indexOf(dowOf(key)) >= 0) { r.wr++; if (isHd(d)) r.wh++; } else { r.dr++; if (isHd(d)) r.dh++; }
  }
  r.p = (r.wr + r.dr) ? tailOracle(r.wh, r.wh + r.dh, r.wr / (r.wr + r.dr)) : 1;
  r.show = r.wr >= c.minWeekendRecorded && r.dr >= c.minWeekdayRecorded && r.wh >= c.minWeekendHeadache && (r.wh / r.wr) >= c.ratio * (r.dh / r.dr) && r.p <= c.alpha;
  return r;
}
function morningOracle(days, today) {
  const c = A.morning, last = SLOTS[SLOTS.length - 1], r = { onset: 0, am: 0 };
  for (let k = 0; k < c.lookbackDays; k++) {
    const d = days[addDays(today, -k)]; if (!d) continue;
    const first = SLOTS.find(s => d.pain[s] != null && d.pain[s] >= 1); if (!first) continue;
    const prev = days[addDays(today, -k - 1)];
    if (prev && prev.pain[last] != null && prev.pain[last] >= 1) continue;
    r.onset++; if (first === SLOTS[0]) r.am++;
  }
  r.p = tailOracle(r.am, r.onset, c.baseRate);
  r.show = c.minDays > 0 && r.am >= c.minDays && r.onset > 0 && r.am / r.onset >= c.ratio && r.p <= c.alpha;
  return r;
}
/* 痛みが「強い」日の連続：直近の期間の日で終わる連続のうち、いちばん長い日数（期間より前から続く分も数える） */
function severeOracle(days, today) {
  const sev = k => { const d = days[addDays(today, -k)]; return !!d && maxPain(d) === TOP; };
  let best = 0;
  for (let k = 0; k < P; k++) { if (!sev(k)) continue; let len = 1; while (sev(k + len)) len++; if (len > best) best = len; }
  return best;
}
/* 出るはずのカード（順番・見出し・「記録から」・「できること」）をすべて作る */
function cardsOracle(days, today, opts) {
  const M = allMetrics(days, today), m0 = M[0], m1 = M[1], moh = mohOracle(M), F = A.frequency, U = A.untreated, C = A.cards, E = A.effect, out = [];
  const mk = (id, vars, o) => {
    o = o || {}; const t = C[o.textId || id], v = pv(vars);
    out.push({ id, title: put(t.title, v), facts: (t.fact ? [put(t.fact, v)] : []).concat(o.facts || []), tips: (o.tips || t.tips || []).map(s => put(s, v)) });
  };
  if (m0.rec < A.minRecordedDays) mk('few_records', { n: m0.rec });
  if (A.painMissing.minDays > 0 && m0.noPain >= A.painMissing.minDays) mk('pain_missing', { n: m0.noPain });
  const chronic = m0.hd >= F.chronicDays, mv = { months: MONTHS, hd: m0.hd };
  if (chronic && moh.level === 'sustained') mk('moh_criteria', mv, { facts: moh.lines });
  else {
    if (chronic) mk('freq_chronic', { n: m0.hd });
    if (moh.level !== 'ok') mk('moh_' + moh.level, mv, { facts: moh.lines });
  }
  const runLen = severeOracle(days, today);
  if (A.severe.minRunDays > 0 && runLen >= A.severe.minRunDays) mk('severe_long', { n: runLen });
  const byH = F.frequentDays > 0 && m0.hd >= F.frequentDays, byI = F.impactDays > 0 && m0.imp >= F.impactDays, byM = moh.level === 'ok' && A.moh.manyDays > 0 && m0.acute >= A.moh.manyDays;
  const prevent = !chronic && RANK[moh.level] < RANK.over && (byH || byI || byM);
  if (prevent) mk('freq_prevent', {}, { facts: [].concat(
    byH ? [put(C.freq_prevent.factHeadache, pv({ n: m0.hd }))] : [], byI ? [put(C.freq_prevent.factImpact, pv({ n: m0.imp }))] : [], byM ? [put(C.freq_prevent.factMeds, pv({ n: m0.acute }))] : []) });
  if (U.minDays > 0 && moh.level === 'ok' && !chronic && m0.unt >= U.minDays && !(m0.acute + m0.unt >= U.maxSumDays && prevent)) mk('untreated', { n: m0.unt });
  const eff = effectOracle(days, today), line = c => effLine(c.name, c.r, c.g);
  const nausea = M.reduce((a, m) => a + m.nausea, 0), lateShown = A.late.minDays > 0 && m0.late >= A.late.minDays;
  if (eff.poor.length) mk('effect_poor', { days: E.lookbackDays }, { facts: eff.poor.map(line).concat(lateShown ? [put(C.effect_poor.factLate, pv({ hours: A.late.gapHours, n: m0.late }))] : []), tips: effTips(moh.level !== 'ok', nausea >= 1) });
  else if (lateShown && moh.level === 'ok' && !chronic) mk('late_intake', { hours: A.late.gapHours, n: m0.late }, { tips: C.late_intake.tips.concat(M.some(m => (m.cls.triptan || 0) > 0) ? C.late_intake.tipsTriptan : []) });
  const can = m0.rec >= A.trend.minRecorded && m1.rec >= A.trend.minRecorded;      // 割合は、割り算でくらべる（計算部分は掛け算でくらべている）
  if (can && m0.hd - m1.hd >= A.trend.up && m0.hd / m0.rec > m1.hd / m1.rec) mk('trend_up', { n: m0.hd, prev: m1.hd });
  if (m0.aura >= 1) mk('aura_note', { n: m0.aura }, { tips: C.aura_note.tips.concat(M.some(m => (m.cls.triptan || 0) > 0) ? C.aura_note.tipsTriptan : []) });
  if (can && m1.hd - m0.hd >= A.trend.down && m0.hd / m0.rec < m1.hd / m1.rec) {
    const mixed = out.some(c => ['alert', 'caution'].indexOf(SPEC[c.id][1]) >= 0);
    mk('trend_down', { n: m0.hd, prev: m1.hd }, { tips: mixed ? C.trend_down.tipsCaution : C.trend_down.tips });
  }
  if (!eff.poor.length && eff.good.length) mk('effect_good', { days: E.lookbackDays }, { facts: eff.good.map(line), tips: (moh.level !== 'ok' ? C.effect_good.tipsOveruse : []).concat(C.effect_good.tips) });
  if (m0.painIn >= A.minRecordedDays && m0.hd === 0 && m0.acute === 0 && m0.imp === 0 && m0.aura === 0) mk('no_headache', { n: m0.painIn });
  O.triggers.map((t, i) => ({ t, i, n: m0.trig[t.id] || 0 })).filter(x => A.trigger.minCount > 0 && x.n >= A.trigger.minCount && A.triggerTips[x.t.id])
    .sort((a, b) => b.n - a.n || a.i - b.i).slice(0, A.trigger.maxCards)
    .forEach(x => mk('trigger_' + x.t.id, { name: x.t.label, n: x.n }, { textId: 'trigger', tips: A.triggerTips[x.t.id] }));
  if (!opts || opts.showMenstruation !== false) { const me = mensOracle(days, today); if (me.show) mk('mens', { cycles: me.cycles, hits: me.hits, before: A.mens.daysBefore, until: A.mens.daysAfterStart + 1 }); }
  const wk = weekendOracle(days, today); if (wk.show) mk('weekend', { days: A.weekend.lookbackDays, wr: wk.wr, wh: wk.wh, dr: wk.dr, dh: wk.dh });
  const mo = morningOracle(days, today); if (mo.show) mk('morning', { n: mo.am, hd: mo.onset, days: A.morning.lookbackDays });
  if (A.attack.minDays > 0 && m0.mig >= A.attack.minDays) mk('attack_migraine_like', { n: m0.mig });
  if (A.attack.minDays > 0 && m0.tth >= A.attack.minDays) mk('attack_tension_like', { n: m0.tth });
  return out;
}
const view = an => an.cards.map(c => ({ id: c.id, title: c.title, facts: Array.from(c.facts), tips: Array.from(c.tips) }));
/* カードの文を、設定の文面から直接作る（「記録から」に足す行は extra で渡す） */
const factOf = (id, vars) => put(A.cards[id].fact, pv(vars));
const tipsOf = (id, vars) => A.cards[id].tips.map(s => put(s, pv(vars)));

/* ============ 1. 設定の点検 ============ */
group('設定の点検（文面・基準の数字・種類分けの辞書）', () => {
  const allowed = {
    few_records: { main: ['period', 'n'] }, pain_missing: { main: ['period', 'n'] }, freq_chronic: { main: ['period', 'n'] },
    moh_criteria: { main: ['period', 'months', 'hd'] }, moh_sustained: { main: ['period', 'months', 'hd'] }, moh_over: { main: ['period', 'months', 'hd'] }, moh_approach: { main: ['period', 'months', 'hd'] },
    severe_long: { main: ['period', 'n'] },
    freq_prevent: { main: ['period'], factHeadache: ['period', 'n'], factImpact: ['period', 'n'], factMeds: ['period', 'n'] },
    untreated: { main: ['period', 'n'] }, effect_poor: { main: ['period', 'days'], factLate: ['period', 'hours', 'n'] }, late_intake: { main: ['period', 'hours', 'n'] },
    trend_up: { main: ['period', 'n', 'prev'] }, aura_note: { main: ['period', 'n'] }, trend_down: { main: ['period', 'n', 'prev'] }, effect_good: { main: ['period', 'days'] }, no_headache: { main: ['period', 'n'] },
    trigger: { main: ['period', 'name', 'n'] }, mens: { main: ['period', 'cycles', 'hits', 'before', 'until'] }, weekend: { main: ['period', 'days', 'wr', 'wh', 'dr', 'dh'] }, morning: { main: ['period', 'n', 'hd', 'days'] },
    attack_migraine_like: { main: ['period', 'n'] }, attack_tension_like: { main: ['period', 'n'] },
  };
  const texts = [];   // [場所, 文]
  const checkVars = (where, s, list) => (String(s).match(/\{(\w+)\}/g) || []).forEach(v => ok(list.indexOf(v.slice(1, -1)) >= 0, where + ' に使えない置き換え文字があります: ' + v));
  Object.keys(allowed).forEach(id => {
    const c = A.cards[id], al = allowed[id];
    ok(!!c, 'カードの文面がありません: ' + id);
    if (!c) return;
    ok(typeof c.title === 'string' && c.title.length > 0, id + ' の見出しが空です');
    if (id !== 'trigger') ok(Array.isArray(c.tips) && c.tips.length >= 1, id + ' の「できること」がありません');
    [c.title, c.fact, c.tipNausea, c.tipOveruse].concat(c.tips || [], c.tipsTriptan || [], c.tipsCaution || [], c.tipsOveruse || []).filter(x => x != null).forEach(s => { checkVars('cards.' + id, s, al.main); texts.push(['cards.' + id, s]); });
    Object.keys(al).filter(k => k !== 'main').forEach(k => {
      ok(typeof c[k] === 'string' && c[k].length > 0, id + ' の ' + k + ' がありません');
      if (typeof c[k] === 'string') { checkVars('cards.' + id + '.' + k, c[k], al[k]); texts.push(['cards.' + id + '.' + k, c[k]]); }
    });
  });
  Object.keys(A.cards).forEach(id => ok(!!allowed[id], 'テストが知らないカードがあります（テストに追加してください）: ' + id));
  Object.keys(A.cards).filter(id => id !== 'trigger').forEach(id => ok(!!SPEC[id], '重要度の表（SPEC）にないカードがあります: ' + id));
  Object.keys(SPEC).forEach(id => ok(!!A.cards[id], '重要度の表（SPEC）に、文面のないカードがあります: ' + id));
  ok(typeof A.cards.effect_poor.tipNausea === 'string' && typeof A.cards.effect_poor.tipOveruse === 'string', 'effect_poor の tipNausea / tipOveruse がありません');
  ok(Array.isArray(A.cards.aura_note.tipsTriptan), 'aura_note の tipsTriptan がありません（足さないときは空の [] にしてください）');
  ok(Array.isArray(A.cards.trend_down.tipsCaution) && A.cards.trend_down.tipsCaution.length >= 1, 'trend_down の tipsCaution がありません');
  ok(Array.isArray(A.cards.late_intake.tipsTriptan), 'late_intake の tipsTriptan がありません（足さないときは空の [] にしてください）');
  ok(Array.isArray(A.cards.effect_good.tipsOveruse) && A.cards.effect_good.tipsOveruse.length >= 1, 'effect_good の tipsOveruse がありません');
  ok(typeof A.text.reviewAlt === 'string', 'text.reviewAlt がありません（しるしを付けないときは "" にしてください）');
  /* カードの文面に、テストが知らない種類の文（tips〜 で始まる名前など）がないこと（点検からもれないようにする） */
  Object.keys(A.cards).forEach(id => Object.keys(A.cards[id]).forEach(k => ok(['title', 'fact', 'tips', 'tipNausea', 'tipOveruse', 'tipsTriptan', 'tipsCaution', 'tipsOveruse'].indexOf(k) >= 0 || (allowed[id] && allowed[id][k]), 'テストが知らない文面の項目があります: cards.' + id + '.' + k)));
  O.triggers.forEach(t => { const tips = A.triggerTips[t.id]; ok(Array.isArray(tips) && tips.length >= 1, 'きっかけ「' + t.label + '」の「できること」がありません'); (tips || []).forEach(s => { checkVars('triggerTips.' + t.id, s, allowed.trigger.main); texts.push(['triggerTips.' + t.id, s]); }); });
  Object.keys(A.triggerTips).forEach(id => ok(O.triggers.some(t => t.id === id), 'triggerTips に、選択肢にないきっかけがあります: ' + id));
  A.medBasics.forEach(b => { ok(typeof b.head === 'string' && b.head.length > 0, 'medBasics に小見出し（head）のない項目があります'); texts.push(['medBasics', b.body]); });
  A.basics.forEach(b => { ok(typeof b.head === 'string' && b.head.length > 0, 'basics に小見出し（head）のない項目があります'); texts.push(['basics', b.body]); });
  A.about.forEach(s => texts.push(['about', s]));
  ok(A.medNew && Array.isArray(A.medNew.items), 'medNew.items がありません（表示しないときは空の [] にしてください）');
  ((A.medNew && A.medNew.items) || []).forEach(s => texts.push(['medNew', s]));
  classes.forEach(c => { if (c.tableNote) texts.push(['medClasses.' + c.id + '.tableNote', c.tableNote]); });
  /* 出さないときは "" にしてよい文（introNote など）は、空のときは点検しない */
  const optionalTexts = ['introNote', 'introEmpty', 'topNotice', 'generalLead', 'mohMultiNote', 'tipsLabel'];
  ['intro', 'priorityNone', 'patternNone', 'medTableNote', 'medTableNoLimit', 'mohSustained', 'reviewNote', 'errorNote', 'reviewError'].concat(optionalTexts).forEach(k => {
    ok(typeof A.text[k] === 'string', 'text.' + k + ' がありません（出さないときは "" にしてください）');
    if (optionalTexts.indexOf(k) < 0 || A.text[k] !== '') texts.push(['text.' + k, A.text[k]]);
  });
  const textVars = { mohItem: ['label', 'days', 'limit', 'max'], mohMulti: ['days', 'limit', 'max'], mohSustained: ['months'], effItem: ['name', 'rated', 'good'], medTableLimit: ['limit', 'max'],
    summaryTitle: ['period'], sumPrev: ['period', 'n'], sumPrevNone: ['period'], medTableTitle: ['period'], medTableNames: ['names'], medTableNone: ['period'] };
  Object.keys(textVars).forEach(k => { ok(typeof A.text[k] === 'string' && A.text[k].length > 0, 'text.' + k + ' がありません'); checkVars('text.' + k, A.text[k], textVars[k]); });
  /* 日数の目安の言い方：{limit}（目安の日数）か {max}（その1日前）が、文に入っている */
  ok(/\{limit\}|\{max\}/.test(A.text.medTableLimit) && /\{limit\}|\{max\}/.test(A.text.mohItem) && /\{limit\}|\{max\}/.test(A.text.mohMulti), '日数の目安の文に {limit} か {max} が入っていません');
  ok(/\{days\}/.test(A.text.mohItem) && /\{label\}/.test(A.text.mohItem) && /\{days\}/.test(A.text.mohMulti), '日数の文に {label} {days} が入っていません');
  /* 「新しい種類の頭痛薬について」に書いた日数が、ラスミジタンの目安の設定と合っている */
  { const dt = clsOf('ditan'), txt = ((A.medNew && A.medNew.items) || []).join('');
    const num = m => Number(m.replace(/[^0-9]/g, ''));
    (txt.match(/月(\d+)日(以上|未満)/g) || []).forEach(m => ok(!dt || !dt.countTowardMoh || num(m) === dt.limitDays, 'medNew の「' + m + '」が、ラスミジタンの目安（月' + (dt && dt.limitDays) + '日）と合っていません'));
    (txt.match(/月(\d+)日まで/g) || []).forEach(m => ok(!dt || !dt.countTowardMoh || num(m) === dt.limitDays - 1, 'medNew の「' + m + '」が、ラスミジタンの目安（月' + (dt && dt.limitDays - 1) + '日まで）と合っていません')); }
  /* ラスミジタンの数え方をトリプタンと変えたときに、「トリプタンと同じ目安」の文が残っていない */
  { const dt = clsOf('ditan'), tri = clsOf('triptan');
    const same = !!(dt && tri && dt.countTowardMoh && dt.limitDays > 0 && dt.limitDays === tri.limitDays && dt.cautionDays === tri.cautionDays);
    const left = [['medClasses の ditan の tableNote', (dt && dt.tableNote) || '']].concat(((A.medNew && A.medNew.items) || []).map(x => ['medNew.items', x])).filter(x => /同じ目安/.test(x[1])).map(x => x[0]);
    ok(same || left.length === 0, '「トリプタンと同じ目安」の文が残っています（' + left.join('、') + '）。ラスミジタンの数え方に合わせて、文を直してください'); }
  /* 数え方を変えたときに、合わない文が残っていない（ラスミジタン・ゲパント）：
     合わせた日数に入れる種類の名前（商品名もふくむ）が、「合わせた日数に入れていません」の文（text.mohMultiNote）に残っていない。
     日数の目安がある種類の tableNote に、「日数の目安は決まっていません」が残っていない */
  [['ditan', 'ラスミジタン'], ['gepant', 'ゲパント']].forEach(([id, word]) => {
    const c = clsOf(id); if (!c) return;
    const left = [word].concat(c.keywords || []).filter((w, i, a) => a.indexOf(w) === i && (A.text.mohMultiNote || '').indexOf(w) >= 0);
    ok(!c.countTowardMoh || left.length === 0, 'text.mohMultiNote に「' + left.join('」「') + '」が残っています（' + id + ' は、合わせた日数に入れる設定です）。文を直してください');
    ok(!(c.countTowardMoh && c.limitDays > 0) || !/目安は決まっていません/.test(c.tableNote || ''), 'medClasses の ' + id + ' の tableNote に「日数の目安は決まっていません」が残っています（目安のある設定です）。文を直してください');
  });
  /* 種類がわからない薬の説明（設定のコメントと同じ考え方）：少ないほうの目安で数える */
  ok(A.unknownClass.countTowardMoh && A.unknownClass.acute && A.unknownClass.limitDays === Math.min.apply(null, classes.filter(c => c.countTowardMoh && c.limitDays > 0).map(c => c.limitDays)), '種類がわからない薬は、いちばん少ない目安で数える設定にしてください');
  /* 基準の数字のつじつま */
  const E = A.effect, U = A.untreated, F = A.frequency, L = A.late;
  eq(SLOTS, ['am', 'pm', 'night'], '時間帯のid（テストの記録の形と同じであること）');
  ok(P >= 7 && A.minRecordedDays >= 1 && A.minRecordedDays <= P, 'periodDays / minRecordedDays の数字が不正です');
  ok(E.minRated >= 1 && E.okNum >= 1 && E.okDen >= E.okNum && E.lookbackDays >= P, 'effect の数字が不正です（okNum は okDen 以下、lookbackDays は periodDays 以上）');
  ok(U.minPain >= 0 && U.minImpact >= 0 && (U.minPain > 0 || U.minImpact > 0) && U.minDays >= 0 && U.maxSumDays >= 1, 'untreated の数字が不正です');
  ok(A.severe && A.severe.minRunDays >= 0 && A.painMissing && A.painMissing.minDays >= 0, 'severe / painMissing の数字が不正です');
  ok(L.minPain >= 1 && L.minPain <= TOP && L.gapHours >= 0 && L.minDays >= 0, 'late の数字が不正です');
  Object.keys(L.slotEnd).forEach(s => ok(SLOTS.indexOf(s) >= 0 && hm(L.slotEnd[s]) != null, 'late.slotEnd の「' + s + '」が不正です（時間帯のidと、時:分 で書いてください）'));
  ok(F.chronicDays > 0 && F.impactDays >= 0 && F.frequentDays >= 0 && (F.frequentDays === 0 || F.frequentDays < F.chronicDays), 'frequency の数字が不正です（frequentDays は 0 か、chronicDays より小さい数）');
  ok(A.trend.minRecorded >= 1 && A.trend.up >= 1 && A.trend.down >= 1, 'trend の数字が不正です');
  ok(A.trigger.minCount >= 0 && A.trigger.maxCards >= 0, 'trigger の数字が不正です');
  ok(A.morning.lookbackDays >= 1 && A.morning.minDays >= 0 && A.morning.ratio > 0 && A.morning.ratio <= 1 && A.morning.baseRate > 0 && A.morning.baseRate < 1 && typeof A.morning.alpha === 'number' && A.morning.alpha >= 0 && A.morning.alpha <= 1, 'morning の数字が不正です（alpha は 0〜1。0 は「表示しない」）');
  ok(A.weekend.lookbackDays >= 14 && A.weekend.minWeekendRecorded >= 1 && A.weekend.minWeekdayRecorded >= 1 && A.weekend.ratio > 0 && typeof A.weekend.alpha === 'number' && A.weekend.alpha >= 0 && A.weekend.alpha <= 1, 'weekend の数字が不正です（alpha は 0〜1。0 は「表示しない」）');
  ok(A.mens.minCycleDays >= 2 && A.mens.daysBefore >= 0 && A.mens.daysAfterStart >= 0 && A.mens.minHits <= 3 && A.mens.minCycles <= 3 && typeof A.mens.alpha === 'number' && A.mens.alpha >= 0 && A.mens.alpha <= 1, 'mens の数字が不正です（alpha は 0〜1。0 は「表示しない」）');
  ok(A.attack.minDays >= 0 && A.attack.throbMinPain >= 1 && A.attack.tightMaxPain >= 1, 'attack の数字が不正です');
  ok(A.moh.sustainedWindows >= 2 && A.moh.sustainedWindows <= 3, 'sustainedWindows は2か3にしてください');
  ok(A.moh.multiLimitDays > 0 && A.moh.manyDays >= 0, 'moh の数字が不正です');
  ok(A.moh.multiCautionDays === 0 || A.moh.multiCautionDays < A.moh.multiLimitDays, 'multiCautionDays は 0 か、multiLimitDays より小さい数にしてください');
  /* 文の長さ（クリニックの書き方のきまり：一文60字以内）。置き換え文字は2けたの数字として数える */
  texts.forEach(([where, s]) => {
    ok(typeof s === 'string' && s.length > 0, where + ' に空の文があります');
    String(s).replace(/\{\w+\}/g, '00').split('。').filter(x => x.trim()).forEach(sent => ok(sent.length <= 60, where + ' の文が60字をこえています（' + sent.length + '字）: ' + sent));
    ok(!/必ず|絶対|治ります|安全です|No\.?1|日本一|乱用/.test(s), where + ' に、効果の保証・最上級・「乱用」にあたる言葉があります: ' + s);
  });
  /* 種類分けの辞書 */
  const seenId = {}, seenKw = {};
  const seps = (A.nameSeparators || []).map(s => String(s).normalize('NFKC'));
  ok(Array.isArray(A.nameSeparators) && Array.isArray(A.nameJoinWords) && A.nameSeparators.concat(A.nameJoinWords).every(s => typeof s === 'string' && s.length > 0), 'nameSeparators / nameJoinWords が不正です');
  classes.forEach(c => {
    ok(!seenId[c.id], '薬の種類のidが重複しています: ' + c.id); seenId[c.id] = 1;
    ok(typeof c.label === 'string' && c.label.length > 0, '薬の種類の名前（label）がありません: ' + c.id);
    ok(c.limitDays >= 0, 'limitDays が不正です: ' + c.id);
    ok(c.cautionDays >= 0 && (c.cautionDays === 0 || c.cautionDays < c.limitDays), 'cautionDays は 0 か、limitDays より小さい数にしてください: ' + c.id);
    ok(typeof c.acute === 'boolean' && typeof c.countTowardMoh === 'boolean', 'acute / countTowardMoh は true か false にしてください: ' + c.id);
    /* limitDays が 0 で countTowardMoh が true の種類は、「その種類だけの目安はないが、合わせた日数には入れる」という設定 */
    ok(!c.countTowardMoh || c.acute, '目安の計算に入れる種類は、acute: true にしてください: ' + c.id);
  });
  A.medClasses.forEach(c => c.keywords.forEach(k => {
    const n = H.normalizeName(k);
    ok(n.length > 0, '空のキーワードがあります: ' + c.id);
    ok(!seenKw[n] || seenKw[n] === c.id, 'キーワードが2つの種類に入っています: ' + k); seenKw[n] = c.id;
    ok(seps.every(s => String(k).normalize('NFKC').indexOf(s) < 0), 'キーワードに、名前の区切りの文字が入っています: ' + k);
    eq(Array.from(H.classifyAll(k)), [c.id], 'キーワードそのままの名前「' + k + '」の種類');
  }));
  A.medTableAlways.forEach(id => ok(!!seenId[id], 'medTableAlways に、ない種類があります: ' + id));
  CONFIG.options.presetMeds.forEach(n => ok(H.classifyMed(n) !== A.unknownClass.id, 'はじめから並ぶ薬「' + n + '」の種類が判別できません'));
});

/* ============ 2. 薬の名前の種類分け ============ */
group('薬の名前の種類分け（名前のゆれ・1つの名前に2つの薬）', () => {
  [['トリプタン', 'triptan'], ['イミグラン', 'triptan'], ['ｲﾐｸﾞﾗﾝ', 'triptan'], ['いみぐらん', 'triptan'], ['マクサルト RPD', 'triptan'], ['スマトリプタン錠50mg', 'triptan'],
   ['市販薬', 'combo'], ['市販の頭痛薬', 'combo'], ['イブ', 'combo'], ['イブA錠', 'combo'], ['イブクイック頭痛薬', 'combo'], ['バファリン', 'combo'], ['バファリンプレミアム', 'combo'],
   ['ロキソニンSプレミアム', 'combo'], ['ﾛｷｿﾆﾝｓプレミアム', 'combo'], ['ロキソニン プレミアム', 'combo'], ['SG配合顆粒', 'combo'], ['ｓｇ配合顆粒', 'combo'],
   ['イブプロフェン', 'simple'], ['ロキソニン', 'simple'], ['ロキソニンS', 'simple'], ['ろきそにん', 'simple'], ['カロナール', 'simple'], ['カロナール500', 'simple'], ['アセトアミノフェン', 'simple'], ['市販のカロナール', 'simple'],
   ['レイボー', 'ditan'], ['ラスミジタン', 'ditan'], ['ナルティーク', 'gepant'], ['リメゲパント', 'gepant'], ['五苓散', 'kampo'], ['呉茱萸湯', 'kampo'], ['ナウゼリン', 'antiemetic'],
   ['クリアミン', 'ergot'], ['トラムセット', 'opioid'], ['トラムセット配合錠', 'opioid'], ['頭痛の薬A', 'other'], ['', 'other'], ['???', 'other'], ['   ', 'other'],
   ['ミグシス', 'prevent'], ['トリプタノール', 'prevent'], ['デパケンR', 'prevent'], ['インデラル', 'prevent'], ['アジョビ', 'prevent'], ['予防の薬', 'prevent'],
   ['アクイプタ', 'gepant'], ['アクイプタ錠60mg', 'gepant'], ['アトゲパント', 'gepant'], ['あくいぷた', 'gepant'], ['ナルティークOD錠', 'gepant'], ['レイボー錠100mg', 'ditan'], ['ゾーミッグRM', 'triptan'], ['エキセドリンA', 'combo'], ['ナロンエース', 'combo'],
   /* のばす音の書き方のゆれ（半角・全角のハイフン、ダッシュ、マイナス、罫線） */
   ['ナルティ－ク', 'gepant'], ['ナルティ-ク', 'gepant'], ['ナルティ―ク', 'gepant'], ['ナルティ−ク', 'gepant'], ['ナルティ‐ク', 'gepant'], ['ナルティ─ク', 'gepant'], ['カロナ-ル', 'simple'], ['レイボ-', 'ditan'],
   /* ひらがな・英字・全角英字・空白・中点 */
   ['はきけどめ', 'antiemetic'], ['吐き気止め', 'antiemetic'], ['吐き気どめ', 'antiemetic'], ['吐気止め', 'antiemetic'], ['吐気どめ', 'antiemetic'], ['はきけ止め', 'antiemetic'], ['EVE', 'combo'], ['eve', 'combo'], ['ＥＶＥ', 'combo'], ['Eve A', 'combo'],
   ['LOXONIN', 'simple'], ['loxonin', 'simple'], ['CALONAL', 'simple'], ['Tylenol', 'simple'], ['かんぽう', 'kampo'], ['漢方薬', 'kampo'], ['ごしゅゆとう', 'kampo'],
   ['ロキ・ソニン', 'simple'], ['ロキ･ソニン', 'simple'], ['ロ キ ソ ニ ン', 'simple'], ['ロキソニン　', 'simple'],
   /* 記録の中の文字をそのまま目印にしても、こわれない */
   ['constructor', 'other'], ['__proto__', 'other'], ['toString', 'other'], ['hasOwnProperty', 'other'], ['とんぷく', 'other'], ['胃薬', 'other'],
  ].forEach(([name, cls]) => { eq(H.classifyMed(name), cls, '種類分け「' + name + '」'); eq(Array.from(H.classifyAll(name)), [cls], '種類分け（すべて）「' + name + '」'); });
  /* 1つの名前に2つ以上の薬を書いたとき */
  [['ロキソニン、ナウゼリン', ['simple', 'antiemetic']], ['ロキソニン,ナウゼリン', ['simple', 'antiemetic']], ['ロキソニン，ナウゼリン', ['simple', 'antiemetic']], ['ﾛｷｿﾆﾝ/ﾅｳｾﾞﾘﾝ', ['simple', 'antiemetic']],
   ['イミグラン＋ロキソニン', ['triptan', 'simple']], ['イミグラン+ロキソニン', ['triptan', 'simple']], ['イミグラン&ナウゼリン', ['triptan', 'antiemetic']], ['イミグラン／ナウゼリン', ['triptan', 'antiemetic']],
   ['イブとロキソニン', ['combo', 'simple']], ['プリンペランとロキソニン', ['antiemetic', 'simple']], ['プリンペラン ロキソニン', ['antiemetic', 'simple']], ['ごしゅゆとうとロキソニン', ['kampo', 'simple']],
   ['イブとロキソニンとナウゼリン', ['combo', 'simple', 'antiemetic']], ['ロキソニンとカロナール', ['simple']], ['ロキソニン、ロキソニン', ['simple']], ['ロキソニン、', ['simple']], ['、', ['other']],
   /* 空白・「・」・「や」でつないだ名前も、区切ったどれもが辞書にあるときは、別々の薬として数える */
   ['イブ ロキソニン', ['combo', 'simple']], ['イブ　ロキソニン', ['combo', 'simple']], ['イブ  ロキソニン', ['combo', 'simple']], [' イブ ロキソニン ', ['combo', 'simple']],
   ['イブ・ロキソニン', ['combo', 'simple']], ['イブ･ロキソニン', ['combo', 'simple']], ['イブやロキソニン', ['combo', 'simple']], ['イブ と ロキソニン', ['combo', 'simple']],
   ['レイボー ロキソニン', ['ditan', 'simple']], ['ロキソニン レイボー', ['simple', 'ditan']], ['イミグラン ロキソニン', ['triptan', 'simple']], ['マクサルト・ロキソニン', ['triptan', 'simple']],
   ['ナルティーク ロキソニン', ['gepant', 'simple']], ['カロナール イブ', ['simple', 'combo']], ['ロキソニン ナウゼリン', ['simple', 'antiemetic']], ['アマージ・ナウゼリン', ['triptan', 'antiemetic']],
   ['イブ ロキソニン ナウゼリン', ['combo', 'simple', 'antiemetic']], ['イブ、ロキソニン ナウゼリン', ['combo', 'simple', 'antiemetic']], ['五苓散 ロキソニン', ['kampo', 'simple']], ['ミグシス ロキソニン', ['prevent', 'simple']],
   ['呉茱萸湯・五苓散', ['kampo']], ['ロキソニン ロキソニン', ['simple']], ['イブやロキソニンとカロナール', ['combo', 'simple']],
   /* 区切ったなかに辞書にない言葉があるときは、切らずに1つの名前として見る（商品名のなかの空白や「・」「と」「や」） */
   ['セデス・ハイ', ['combo']], ['ロキソニンS プレミアム', ['combo']], ['ロキソニン・プレミアム', ['combo']], ['バファリン プレミアム', ['combo']], ['カロナール 500', ['simple']], ['イブ A錠', ['combo']],
   ['SG 配合 顆粒', ['combo']], ['はやめのイブ', ['combo']], ['おやすみ前のロキソニン', ['simple']], ['鎮痛剤 ロキソニン', ['simple']], ['ロキソニン 60mg', ['simple']], ['ロキソニン（朝）', ['simple']],
   ['レルパックス 20', ['triptan']], ['イミグラン 点鼻', ['triptan']], ['エムガルティ 注射', ['prevent']], ['プレミアム', ['other']], ['やく', ['other']], ['と', ['other']], ['・', ['other']], ['や', ['other']],
   /* 区切りがないときは、いちばん長く一致した1つだけ（いまの限界） */
   ['イブロキソニン', ['simple']], ['レイボーロキソニン', ['simple']], ['五苓散ロキソニン', ['simple']], ['ミグシストリプタン', ['triptan']],
   /* 区切りの前や後ろが空のときは、空の部分を見ない（「種類がわからない薬」を足さない） */
   ['ナウゼリン、', ['antiemetic']], ['、ナウゼリン', ['antiemetic']], ['五苓散,', ['kampo']], ['ミグシス/', ['prevent']], ['ナウゼリン、、ロキソニン', ['antiemetic', 'simple']],
   /* 区切りなしで続けて書いた2つめは、頭痛のときに飲む薬だけを拾う（吐き気止め・漢方薬・予防の薬は拾わない） */
   ['プリンペラン五苓散', ['antiemetic']], ['五苓散プリンペラン', ['antiemetic']],
   /* 区切りなしで、吐き気止めのすぐ前やすぐ後ろに頭痛薬の名前を書いたときは、頭痛薬も数える */
   ['ロキソニンプリンペラン', ['antiemetic', 'simple']], ['プリンペランロキソニン', ['antiemetic', 'simple']], ['ナウゼリンイブ', ['antiemetic', 'combo']], ['イブナウゼリン', ['antiemetic', 'combo']],
   /* 空白で区切ると、それぞれを別の薬として数える（多めに数える側のずれ。いまの限界） */
   ['市販 ロキソニン', ['combo', 'simple']], ['予防 トリプタン', ['prevent', 'triptan']], ['ナルティーク 予防', ['gepant', 'prevent']],
   /* 区切ったなかに辞書にない名前があるとき：ほかに頭痛薬があれば数えない。なければ「種類がわからない薬」も入れる */
   ['ロキソニン、胃薬', ['simple']], ['ナウゼリン、胃薬', ['antiemetic', 'other']], ['胃薬、ナウゼリン', ['antiemetic', 'other']], ['胃薬、整腸剤', ['other']],
   /* いちばん長く一致した種類を採用。同じ長さなら、先に書いた種類 */
   ['予防のトリプタン', ['triptan']], ['予防の配合薬', ['combo']], ['イブプロフェン配合', ['simple']],
   /* いまの限界：辞書にない言い方と「と」でつないだ名前は、辞書にある側だけを数える */
   ['頭痛の薬と吐き気止め', ['antiemetic']],
  ].forEach(([name, list]) => { eq(Array.from(H.classifyAll(name)), list, '種類分け（すべて）「' + name + '」'); eq(H.classifyMed(name), list[0], '種類分け（いちばん前）「' + name + '」'); });
  CLS.forEach((list, name) => eq(Array.from(H.classifyAll(name)), list, 'テストで使う名前の種類分け「' + name + '」'));
  /* つなぐ言葉は、2文字以上でもよい（設定を一時的に書き換えて確かめる。ほかの確認で使っていない名前を使う） */
  withConfig(A, { nameJoinWords: ['および'] }, () => {
    eq(Array.from(H.classifyAll('イブおよびロキソニン錠')), ['combo', 'simple'], 'つなぐ言葉が3文字のとき');
    eq(Array.from(H.classifyAll('ロキソニンおよびイブA')), ['simple', 'combo'], 'つなぐ言葉が3文字のとき（逆の順）');
    eq(Array.from(H.classifyAll('イブ ロキソニン錠')), ['simple'], 'つなぐ言葉から外した空白では、分けない');
  });
  /* 名前のそろえ方 */
  [['ﾛｷｿﾆﾝ', 'ロキソニン'], ['ろきそにん', 'ロキソニン'], ['ロキ ソニン', 'ロキソニン'], ['ロキ・ソニン', 'ロキソニン'], ['ＥＶＥ', 'eve'], ['カロナ-ル', 'カロナール'], ['カロナ－ル', 'カロナール'], ['', ''], [null, ''], [undefined, '']]
    .forEach(([raw, n]) => eq(H.normalizeName(raw), n, '名前のそろえ方「' + raw + '」'));
});

/* ============ 2b. 小さな部品 ============ */
group('小さな部品（文の置き換え・種類の取り出し）', () => {
  eq(H.fmt('a{x}b{y}c', { x: 1 }), 'a1bc', '渡されていない置き換え文字は、空になる');
  eq(H.fmt('a{x}b', null), 'ab', '置き換える値が何もないとき');
  eq(H.fmt('{x}/{y}', { x: 0, y: '' }), '0/', '0 はそのまま出る');
  eq(H.fmt(12, {}), '12', '文字でないものも文字にする');
  ok(H.classById('triptan') === clsOf('triptan'), '種類の取り出し');
  ok(H.classById('zzz') === A.unknownClass && H.classById(undefined) === A.unknownClass, '知らない種類の名前は「種類がわからない薬」');
  /* 種類分けの結果は覚えておいて使い回す。返した一覧を書き換えても、次の結果は変わらない */
  { const name = 'ロキソニン、ナウゼリン'; H.classifyAll(name); const a = H.classifyAll(name); a.push('x'); a[0] = 'y'; eq(Array.from(H.classifyAll(name)), ['simple', 'antiemetic'], '返した一覧を書き換えても、次の結果は変わらない'); }
});

/* ============ 3. 薬の日数（1種類）の総当たり ============ */
group('薬の日数の目安：1種類 × 日数0〜' + P + ' × 前の2期間（同じ日に2回飲んでも1日）', () => {
  classes.forEach(c => {
    const L = c.limitDays, name = sampleName(c), prevVals = [0, Math.max(0, L - 1), L, P].filter((v, i, a) => a.indexOf(v) === i);
    for (let d0 = 0; d0 <= P; d0++) prevVals.forEach(d1 => prevVals.forEach(d2 => {
      const b = builder(TODAY);
      [d0, d1, d2].forEach((d, w) => { for (let j = 0; j < d; j++) b.set(w * P + j, { p: [0, 1, 0], m: [[name, '13:00', null], [name, '19:00', null]] }); });
      b.fill(0, 3 * P - 1);                                                            // 頭痛のない日も記録する（記録した日数と頭痛の日数を別の数にする）
      const an = run(b), tag = c.id + ' ' + [d0, d1, d2].join('/');
      const exp = c.countTowardMoh && d0 > 0 ? stateOracle(d0, L, c.cautionDays, [d1, d2]) : 'ok';
      eq(an.moh.level, exp, tag + ' の段階');
      eq(mohCards(an), mohCardOracle(exp, d0), tag + ' のカード');
      const chronicCard = d0 >= CHRONIC && exp !== 'sustained';
      eq(hasCard(an, 'freq_chronic'), chronicCard, tag + ' の「月の半分以上」');
      if (chronicCard && hasCard(an, 'freq_chronic')) eq(view(an).find(x => x.id === 'freq_chronic'), { id: 'freq_chronic', title: put(A.cards.freq_chronic.title, pv()), facts: [factOf('freq_chronic', { n: d0 })], tips: tipsOf('freq_chronic', { n: d0 }) }, tag + ' の「月の半分以上」の文');
      const it = an.moh.items.find(x => x.id === c.id);
      if (d0 > 0) eq(it && [it.days, it.limit, it.counted, Array.from(it.names), it.state], [d0, L, !!c.countTowardMoh, [name], c.countTowardMoh ? exp : 'ok'], tag + ' の表の行');
      else ok(!it, tag + ' は表の行なし');
      eq([an.summary.recorded, an.summary.headache, an.summary.medDays], [P, d0, c.acute ? d0 : 0], tag + ' のまとめ');
      if (exp !== 'ok') {   // カードの「記録から」：その種類の行（日数と目安）と、続いているときの行
        const id = mohCardOracle(exp, d0)[0], card = cardOf(an, id), line = put(A.text.mohItem, { label: c.label, days: d0, limit: L, max: L - 1 });
        const sus = exp === 'sustained' ? [put(A.text.mohSustained, { months: MONTHS })] : [];
        const head = id === 'moh_criteria' ? [factOf('moh_criteria', { hd: d0, months: MONTHS })] : [];
        eq(card && [card.title, Array.from(card.facts), Array.from(card.tips)], [put(A.cards[id].title, pv({ hd: d0, months: MONTHS })), head.concat([line], nameLine([name], c), sus), tipsOf(id, { hd: d0, months: MONTHS })], tag + ' のカードの文');
      }
    }));
  });
  /* 目安の計算に入れない種類は、日数の目安の数字が書いてあっても、注意の印を付けない（設定を一時的に書き換えて確かめる） */
  { const g = clsOf('gepant');
    withConfig(g, { limitDays: 5, cautionDays: 3 }, () => {
      const b = builder(TODAY); for (let j = 0; j < 12; j++) b.set(j, { p: [0, 1, 0], m: [[sampleName(g), '13:00', null]] });
      const an = run(b), it = an.moh.items.find(x => x.id === 'gepant');
      eq([an.moh.level, it && it.state, it && it.days, mohCards(an)], ['ok', 'ok', 12, []], '目安の計算に入れない種類');
    }); }
});

/* ============ 3b. 1つの名前に2つの薬を書いたときの日数 ============ */
group('薬の日数の目安：1つの名前に2つの薬を書いたとき', () => {
  const ML = A.moh.multiLimitDays, MC = A.moh.multiCautionDays;
  [['イブとロキソニン', ['combo', 'simple']], ['ロキソニン、ナウゼリン', ['simple', 'antiemetic']], ['プリンペラン ロキソニン', ['antiemetic', 'simple']], ['ナウゼリン、胃薬', ['antiemetic', 'other']], ['イミグラン＋ロキソニン', ['triptan', 'simple']],
   ['イブ ロキソニン', ['combo', 'simple']], ['レイボー ロキソニン', ['ditan', 'simple']], ['トリプタン・カロナール', ['triptan', 'simple']], ['イブやロキソニン', ['combo', 'simple']], ['ナルティーク ロキソニン', ['gepant', 'simple']]].forEach(([name, list]) => {
    for (let n = 0; n <= 16; n++) {
      const b = builder(TODAY); for (let j = 0; j < n; j++) b.set(j, { p: [0, 2, 0], m: [[name, '13:00', null]] });
      const an = run(b), tag = '「' + name + '」を' + n + '日';
      const cs = list.map(clsOf), counted = cs.filter(c => c.countTowardMoh);
      const single = counted.map(c => base3(n, c.limitDays, c.cautionDays));
      const multi = counted.length >= 2 && single.indexOf('over') < 0 && n > 0 ? base3(n, ML, MC) : 'ok';
      eq(an.moh.items.map(it => [it.id, it.days]), n > 0 ? classes.filter(c => list.indexOf(c.id) >= 0).map(c => [c.id, n]) : [], tag + ' の種類ごとの日数');
      eq(an.moh.level, n > 0 ? maxState(single.concat([multi])) : 'ok', tag + ' の段階');
      eq([an.moh.multi.days, an.moh.multi.classes], [counted.length && n > 0 ? n : 0, n > 0 ? counted.length : 0], tag + ' の合わせた日数');
      eq(an.summary.medDays, cs.some(c => c.acute) ? n : 0, tag + ' の「頭痛薬を飲んだ日」');
    }
  });
});

/* ============ 3c. カードの「記録から」：記録した名前の行と、合わせた日数の注記 ============ */
group('薬のカードの「記録から」（記録した名前の行・合わせた日数の注記）', () => {
  const T = clsOf('triptan'), S = clsOf('simple'), C = clsOf('combo'), U = A.unknownClass, X = A.text, TL = T.limitDays;
  const ML = A.moh.multiLimitDays, MC = A.moh.multiCautionDays;
  const item = (c, d) => put(X.mohItem, { label: c.label, days: d, limit: c.limitDays, max: c.limitDays - 1 });
  const multiL = d => put(X.mohMulti, { days: d, limit: ML, max: ML - 1 });
  const namesL = list => put(X.medTableNames, { names: list.join('、') });
  /* list＝[[名前, 日数], …]。前に書いたものほど新しい日に入れる */
  const days = list => { const b = builder(TODAY); let k = 0; list.forEach(([name, n]) => { for (let j = 0; j < n; j++) b.set(k++, { p: [0, 2, 0], m: [[name, '13:00', null]] }); }); return b; };
  const factsOf = b => { const an = run(b), id = mohCards(an)[0]; return id ? Array.from(cardOf(an, id).facts) : null; };
  /* 種類の名前そのまま（書き方のゆれをふくむ）で記録したときは、名前の行を出さない */
  ['トリプタン', 'ﾄﾘﾌﾟﾀﾝ', 'とりぷたん', ' トリプタン ', 'トリ・プタン'].forEach(n => eq(factsOf(days([[n, TL]])), [item(T, TL)], '種類の名前そのままの記録「' + n + '」は、名前の行なし'));
  /* ちがう名前で記録したときは、日数の行のすぐ次に出す */
  eq(factsOf(days([['イミグラン', TL]])), [item(T, TL), namesL(['イミグラン'])], '記録した名前の行');
  { const eg = clsOf('ergot'), dt = clsOf('ditan');
    if (eg && eg.countTowardMoh && eg.limitDays > 0) eq(factsOf(days([['クリアミン', eg.limitDays]])), [item(eg, eg.limitDays), namesL(['クリアミン'])], '記録した名前の行（エルゴタミン）');
    /* ラスミジタンを日数の目安に入れる設定にしたときも、名前の行を出す（いまの設定では、目安に入れていないので、カードは出ない） */
    if (dt && dt.countTowardMoh && dt.limitDays > 0) eq(factsOf(days([['レイボー', dt.limitDays]])), [item(dt, dt.limitDays), namesL(['レイボー'])], '記録した名前の行（ラスミジタン）');
    else eq(factsOf(days([['レイボー', P]])), null, 'ラスミジタンだけを毎日飲んでも、薬の日数のカードは出さない'); }
  /* 見本の例36：合わせた日数に入れていない薬（ゲパント、ラスミジタン）があるときの文が、カードに出る */
  { const e36 = EX.find('awasete-nozoku'), an36 = e36 ? H.analyze(e36.build(TODAY).days, TODAY, {}) : null, c36 = an36 && cardOf(an36, 'moh_approach');
    ok(!!c36 && Array.from(c36.facts).indexOf(X.mohMultiNote) >= 0, '見本「合わせた日数に入れない薬」で、書きそえる文が出る');
    if (an36) eq(an36.moh.items.filter(it => !it.counted && it.days > 0).map(it => it.id).sort(), ['ditan', 'gepant'], '見本「合わせた日数に入れない薬」の、目安に入れない種類'); }
  /* 古い日から順に、同じ名前は1回だけ。種類の名前そのままの記録は、ならべない */
  if (TL >= 4) eq(factsOf(days([['イミグラン', TL - 3], ['マクサルト', 1], ['トリプタン', 1], ['イミグラン', 1]])), [item(T, TL), namesL(['イミグラン', 'マクサルト'])], '記録した名前の順番');
  if (TL >= 4) eq(factsOf(days([['マクサルト', TL - 2], ['イミグラン', 1], ['ｲﾐｸﾞﾗﾝ', 1]])), [item(T, TL), namesL(['ｲﾐｸﾞﾗﾝ', 'イミグラン', 'マクサルト'])], '書き方のちがう名前は、記録したとおりにならべる');
  /* 名前のない薬・空白だけの名前は、ならべない */
  eq(factsOf(days([['', U.limitDays]])), [item(U, U.limitDays)], '名前のない薬は、名前の行なし');
  eq(factsOf(days([['   ', U.limitDays]])), [item(U, U.limitDays)], '空白だけの名前は、名前の行なし');
  if (U.limitDays >= 2) eq(factsOf(days([['', 1], ['なぞの薬', U.limitDays - 1]])), [item(U, U.limitDays), namesL(['なぞの薬'])], '名前のない薬と、名前のある薬');
  /* 文を "" にすると、その行を出さない */
  withConfig(X, { medTableNames: '' }, () => eq(factsOf(days([['イミグラン', TL]])), [item(T, TL)], 'medTableNames を空にしたときは、名前の行なし'));
  /* 表とカードの「記録された名前」：種類の名前と同じ名前（全角・半角のちがいをふくむ）と、空の名前は出さない */
  eq(Array.from(H.otherNames({ label: 'トリプタン', names: ['トリプタン', 'イミグラン', '', 'ﾄﾘﾌﾟﾀﾝ', ' '] })), ['イミグラン'], '記録された名前：種類の名前と同じ名前・空の名前は出さない');
  eq(Array.from(H.otherNames({ label: 'トリプタン' })), [], '記録された名前：名前がないとき');
  if (TL === 10 && S.limitDays === 15 && S.cautionDays === 10 && T.cautionDays === 8 && C.limitDays === 10 && ML === 10 && MC === 8) {
    /* 1つの名前に2つの薬を書いたとき：どちらの種類の行にも、その名前を出す */
    eq(factsOf(days([['イブとロキソニン', 10]])), [item(C, 10), namesL(['イブとロキソニン']), item(S, 10), namesL(['イブとロキソニン'])], '1つの名前に2つの薬');
    /* 合わせた日数の行と、その注記（目安の計算に入れない頭痛薬の記録があるときだけ） */
    eq(factsOf(days([['トリプタン', 5], ['ロキソニン', 4]])), [multiL(9)], '合わせた日数の行だけ');
    eq(factsOf(days([['ナルティーク', 3], ['トリプタン', 5], ['ロキソニン', 4]])), [multiL(9), X.mohMultiNote], 'ゲパントの記録があるときは、注記を足す');
    eq(factsOf(days([['五苓散', 3], ['トリプタン', 5], ['ロキソニン', 4]])), [multiL(9)], '漢方薬の記録では、注記を足さない');
    eq(factsOf(days([['ミグシス', 3], ['トリプタン', 5], ['ロキソニン', 4]])), [multiL(9)], '予防の薬の記録では、注記を足さない');
    eq(factsOf(days([['ナルティーク', 3], ['トリプタン', 8]])), [item(T, 8)], '合わせた日数の行がないときは、注記も足さない');
    eq(factsOf(days([['ナルティーク', 3], ['イミグラン', 8], ['ロキソニン', 1]])), [item(T, 8), namesL(['イミグラン']), multiL(9), X.mohMultiNote], '種類の行・名前の行・合わせた日数の行・注記の順');
    withConfig(X, { mohMultiNote: '' }, () => eq(factsOf(days([['ナルティーク', 3], ['トリプタン', 5], ['ロキソニン', 4]])), [multiL(9)], 'mohMultiNote を空にしたときは、注記なし'));
  }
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
      const an = run(b), tag = ia + '+' + ib + ' ' + [a, bb, o].join('/');
      const sa = ca.countTowardMoh && a > 0 ? stateOracle(a, ca.limitDays, ca.cautionDays, []) : 'ok';
      const sb = cb.countTowardMoh && bb > 0 ? stateOracle(bb, cb.limitDays, cb.cautionDays, []) : 'ok';
      const used = (ca.countTowardMoh && a > 0 ? 1 : 0) + (cb.countTowardMoh && bb > 0 ? 1 : 0);
      const totalDays = (ca.countTowardMoh ? a : 0) + (cb.countTowardMoh ? bb : 0) - (ca.countTowardMoh && cb.countTowardMoh ? o : 0);
      const anyOver = RANK[sa] >= 2 || RANK[sb] >= 2;
      const sm = used >= 2 && !anyOver ? stateOracle(totalDays, A.moh.multiLimitDays, A.moh.multiCautionDays, []) : 'ok';
      const exp = maxState([sa, sb, sm]);
      eq(an.moh.level, exp, tag + ' の段階');
      eq([an.moh.multi.days, an.moh.multi.classes, an.moh.multi.state], [totalDays, used, sm], tag + ' の合わせた日数');
      eq(mohCards(an), mohCardOracle(exp, a + bb - o), tag + ' のカード');
      if (exp !== 'ok') {   // カードの「記録から」：目安に近い・目安以上の種類を設定の並び順に1行ずつ、合わせた日数の行は最後
        const order = classes.map(c => c.id), lines = [];
        [[ca, a, sa], [cb, bb, sb]].sort((x, y) => order.indexOf(x[0].id) - order.indexOf(y[0].id)).forEach(([c, d, st]) => { if (st !== 'ok') { lines.push(put(A.text.mohItem, { label: c.label, days: d, limit: c.limitDays, max: c.limitDays - 1 })); lines.push.apply(lines, nameLine([sampleName(c)], c)); } });
        if (sm !== 'ok') {
          lines.push(put(A.text.mohMulti, { days: totalDays, limit: A.moh.multiLimitDays, max: A.moh.multiLimitDays - 1 }));
          if (A.text.mohMultiNote && [[ca, a], [cb, bb]].some(([c, d]) => d > 0 && c.acute && !c.countTowardMoh)) lines.push(A.text.mohMultiNote);
        }
        eq(Array.from(cardOf(an, mohCards(an)[0]).facts), lines, tag + ' の「記録から」');
      }
      const acuteDays = (ca.acute ? a : 0) + (cb.acute ? bb : 0) - (ca.acute && cb.acute ? o : 0);
      eq(an.windows[0].acuteDays, acuteDays, tag + ' の頭痛薬の日数');
      eq(an.summary.medDays, acuteDays, tag + ' のまとめの「頭痛薬を飲んだ日」');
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
    'まとめて書いた名前で目安ちょうど': [['イブとロキソニン', ML]],
  };
  const fillWindows = lists => { const b = builder(TODAY); lists.forEach((list, w) => { let off = w * P; list.forEach(([name, n]) => { for (let j = 0; j < n; j++) b.set(off++, { p: [0, 1, 0], m: [[name, '13:00', null]] }); }); }); return b; };
  const keys = Object.keys(SC);
  keys.forEach(k0 => keys.forEach(k1 => keys.forEach(k2 => {
    const b = fillWindows([SC[k0], SC[k1], SC[k2]]), an = run(b), e = mohOracle(allMetrics(b.days, TODAY)), exp = e.level, tag = [k0, k1, k2].join(' ← ');
    eq(an.moh.level, exp, tag + ' の段階');
    eq(mohCards(an), mohCardOracle(exp, an.summary.headache), tag + ' のカード');
    /* 表の印：「続く」の印は、「続いている」ときに、その行の種類だけで3つの期間とも目安以上だった行にだけ付く */
    eq(an.moh.items.map(it => [it.id, it.days, it.state]), e.items, tag + ' の表の行');
    eq([an.moh.multi.days, an.moh.multi.classes, an.moh.multi.state], e.multi, tag + ' の表の行（合わせた日数）');
    an.moh.items.forEach(it => ok(exp === 'sustained' || it.state !== 'sustained', tag + ' の表の印（' + it.id + '）'));
    ok(exp === 'sustained' || an.moh.multi.state !== 'sustained', tag + ' の表の印（合わせた日数）');
    if (exp !== 'ok') eq(Array.from(cardOf(an, mohCards(an)[0]).facts).slice(mohCards(an)[0] === 'moh_criteria' ? 1 : 0), e.lines, tag + ' の「記録から」');
    if (exp === 'sustained') ok(cardOf(an, mohCards(an)[0]).facts.indexOf(put(A.text.mohSustained, { months: MONTHS })) >= 0, tag + ' の「続いています」の行');
  })));
  /* 日数の目安の文に {max}（目安の1日前）を使った場合も、正しい数字が入る（設定を一時的に書き換えて確かめる） */
  withConfig(A.text, { mohItem: '{label}|{days}|{limit}|{max}', mohMulti: 'multi|{days}|{limit}|{max}' }, () => {
    const a1 = run(fillWindows([[['トリプタン', T.limitDays]]]));
    eq((cardOf(a1, mohCards(a1)[0]) || { facts: [] }).facts[0], [T.label, T.limitDays, T.limitDays, T.limitDays - 1].join('|'), '{max} の置き換え（種類ごと）');
    const a2 = run(fillWindows([SC['2種類を合わせて目安ちょうど']]));
    ok(cardOf(a2, mohCards(a2)[0]).facts.indexOf(['multi', ML, ML, ML - 1].join('|')) >= 0, '{max} の置き換え（合わせた日数）');
  });
  /* はっきりした例（期待を直接書く。初期値のときだけ確認） */
  const lv = (...lists) => run(fillWindows(lists)).moh.level;
  if (T.limitDays === 10 && C.limitDays === 10 && S.limitDays === 15 && T.cautionDays === 8 && C.cautionDays === 8 && S.cautionDays === 10 && ML === 10 && need === 3 && P === 30) {
    eq(lv([['トリプタン', 10]], [['トリプタン', 10]], [['トリプタン', 10]]), 'sustained', '同じ薬で3期間');
    eq(lv([['トリプタン', 10]], [['市販薬', 10]], [['トリプタン', 10]]), 'sustained', '薬が入れ替わっても、3期間とも目安以上なら「続いている」');
    eq(lv([['トリプタン', 10]], [['トリプタン', 6], ['市販薬', 5]], [['トリプタン', 11]]), 'sustained', '途中の期間が「合わせて目安以上」でも「続いている」');
    eq(lv([['トリプタン', 5], ['ロキソニン', 6]], [['トリプタン', 5], ['ロキソニン', 6]], [['トリプタン', 5], ['ロキソニン', 6]]), 'sustained', '合わせた日数で3期間');
    eq(lv([['トリプタン', 5], ['ロキソニン', 6]], [['ロキソニン', 12]], [['ロキソニン', 12]]), 'over', '前の期間が痛み止めだけ12日（目安未満）なら「続いている」としない');
    eq(lv([['トリプタン', 10]], [['トリプタン', 9]], [['トリプタン', 10]]), 'over', '途中に目安未満の期間があれば「続いている」としない');
    eq(lv([['トリプタン', 10]], [['ナルティーク', 20]], [['トリプタン', 10]]), 'over', 'ゲパントだけの期間は、目安以上に数えない');
    eq(lv([['トリプタン', 9]], [['トリプタン', 10]], [['トリプタン', 10]]), 'approach', '直近が目安未満なら「続いている」としない');
    eq(lv([['トリプタン', 10]], [['トリプタン', 10]], []), 'over', '2期間だけでは「続いている」としない');
    eq(lv([['市販薬', 9]]), 'approach', '複合鎮痛薬・市販薬は9日で「目安に近い」');
    eq(lv([['市販薬', 10]]), 'over', '複合鎮痛薬・市販薬は10日で「目安以上」');
    eq(lv([['ロキソニン', 14]]), 'approach', '痛み止めだけなら14日は「目安に近い」');
    eq(lv([['ロキソニン', 15]]), 'over', '痛み止めだけなら15日で「目安以上」');
    eq(lv([['レイボー', 25]]), 'ok', 'ラスミジタンは日数の目安に数えない');
    eq(lv([['トリプタン', 7], ['レイボー', 10]]), 'ok', 'ラスミジタンは、合わせた日数にも入れない');
    eq(lv([['アクイプタ', 25]]), 'ok', 'アトゲパントは日数の目安に数えない');
    eq(lv([['ナルティーク', 25]]), 'ok', 'ゲパントは日数の目安に数えない');
    eq(lv([['イブとロキソニン', 8]]), 'approach', 'まとめて書いた2つの薬は、合わせた日数で8日から「目安に近い」');
    /* 表の行の印（期待を直接書く） */
    const rows = (...lists) => { const an = run(fillWindows(lists)); return [an.moh.level, an.moh.items.map(it => it.id + ':' + it.state).join(' '), an.moh.multi.state]; };
    eq(rows([['トリプタン', 10]], [['トリプタン', 10]], [['トリプタン', 10]]), ['sustained', 'triptan:sustained', 'ok'], '表の印：同じ薬で3期間');
    eq(rows([['トリプタン', 10]], [['市販薬', 10]], [['トリプタン', 10]]), ['sustained', 'triptan:over', 'ok'], '表の印：途中で薬が入れ替わったときは「目安以上」のまま');
    eq(rows([['トリプタン', 10]], [['トリプタン', 10]], [['市販薬', 10]]), ['sustained', 'triptan:over', 'ok'], '表の印：いちばん前の期間だけ別の薬');
    eq(rows([['トリプタン', 10], ['ロキソニン', 15]], [['トリプタン', 10]], [['トリプタン', 10]]), ['sustained', 'triptan:sustained simple:over', 'ok'], '表の印：2種類とも目安以上で、続いているのは1種類だけ');
    eq(rows([['トリプタン', 10], ['ロキソニン', 14]], [['トリプタン', 10]], [['トリプタン', 10]]), ['sustained', 'triptan:sustained simple:approach', 'ok'], '表の印：目安に近い行は、そのまま');
    eq(rows([['トリプタン', 5], ['ロキソニン', 6]], [['トリプタン', 5], ['ロキソニン', 6]], [['トリプタン', 5], ['ロキソニン', 6]]), ['sustained', 'triptan:ok simple:ok', 'sustained'], '表の印：合わせた日数で3期間');
    eq(rows([['トリプタン', 5], ['ロキソニン', 6]], [['トリプタン', 10]], [['トリプタン', 10]]), ['sustained', 'triptan:ok simple:ok', 'sustained'], '表の印：前の期間は1種類で目安以上、直近は合わせた日数で目安以上');
    eq(rows([['トリプタン', 10]], [['トリプタン', 10]], [['トリプタン', 9]]), ['over', 'triptan:over', 'ok'], '表の印：続いていないときは「目安以上」');
    eq(rows([['トリプタン', 10], ['ナルティーク', 20]], [['トリプタン', 10], ['ナルティーク', 20]], [['トリプタン', 10], ['ナルティーク', 20]]), ['sustained', 'gepant:ok triptan:sustained', 'ok'], '表の印：ゲパントの行には印が付かない');
    /* 目安の計算に入れない種類（countTowardMoh が false）は、目安の日数が入っていても数えない（設定を一時的に書き換えて確かめる） */
    withConfig(H.classById('gepant'), { limitDays: 10, cautionDays: 8 }, () => {
      eq(rows([['ナルティーク', 12]]), ['ok', 'gepant:ok', 'ok'], '数えない種類は、目安の日数を入れても段階を付けない');
      eq(lv([['トリプタン', 10]], [['ナルティーク', 12]], [['ナルティーク', 12]]), 'over', '数えない種類だけの期間は、目安以上に数えない');
    });
    /* 0＝使わない、の設定（設定を一時的に書き換えて確かめる） */
    withConfig(A.moh, { multiLimitDays: 0 }, () => eq(rows([['トリプタン', 6], ['ロキソニン', 6]]), ['ok', 'triptan:ok simple:ok', 'ok'], '合わせた日数の目安を0にすると、合わせた日数では知らせない'));
    withConfig(A.moh, { multiCautionDays: 0 }, () => { eq(rows([['トリプタン', 4], ['ロキソニン', 5]]), ['ok', 'triptan:ok simple:ok', 'ok'], '合わせた日数の「目安に近い」を0にすると、目安の1日前でも知らせない'); eq(rows([['トリプタン', 5], ['ロキソニン', 5]])[2], 'over', '合わせた日数の「目安に近い」を0にしても、目安以上は知らせる'); });
    withConfig(T, { cautionDays: 0 }, () => { eq(lv([['トリプタン', 9]]), 'ok', '「目安に近い」の日数を0にすると、目安の1日前でも知らせない'); eq(lv([['トリプタン', 10]]), 'over', '「目安に近い」の日数を0にしても、目安以上は知らせる'); });
    withConfig(A.moh, { sustainedWindows: 1 }, () => eq(lv([['トリプタン', 10]], [['トリプタン', 10]], [['トリプタン', 10]]), 'over', '続けてみる期間の数を1にすると、「続いている」は出さない'));
    withConfig(A.moh, { sustainedWindows: 2 }, () => {
      eq(lv([['トリプタン', 10]], [['トリプタン', 10]], []), 'sustained', '続けてみる期間の数を2にすると、2期間で「続いている」');
      eq(lv([['トリプタン', 10]], [['トリプタン', 9]], [['トリプタン', 10]]), 'over', '続けてみる期間の数を2にしても、前の期間が目安未満なら「続いている」としない');
    });
    /* いちばん小さい数字（1日）の設定でも、決まりどおりに動く（設定を一時的に書き換えて確かめる） */
    withConfig(T, { limitDays: 1, cautionDays: 0 }, () => {
      eq(lv([['トリプタン', 1]]), 'over', '目安の日数を1にすると、1日で「目安以上」');
      eq(lv([['トリプタン', 1]], [['ロキソニン', 1]], [['ロキソニン', 1]]), 'over', '目安の日数を1にしても、その薬の記録がない期間は、目安以上に数えない');
      eq(rows([['トリプタン', 1]], [['市販薬', 10]], [['市販薬', 10]]), ['sustained', 'triptan:over', 'ok'], '目安の日数を1にしても、その薬の記録がない期間があれば、行の印は「目安以上」のまま');
    });
    withConfig(T, { cautionDays: 1 }, () => eq(lv([['トリプタン', 1]]), 'approach', '「目安に近い」の日数を1にすると、1日で知らせる'));
  }
});

/* ============ 5. 頭痛の日数・支障の日数 ============ */
group('頭痛の日数 × 支障のあった日数（薬の記録なし）', () => {
  const F = A.frequency, FP = A.cards.freq_prevent, U = A.untreated;
  for (let h = 0; h <= P; h++) for (let i = 0; i <= h; i++) {
    const b = builder(TODAY);
    for (let j = 0; j < h; j++) b.set(j, { p: [0, 1, 0], i: j < i ? 1 : 0 });
    b.fill(0, 3 * P - 1);
    const an = run(b), tag = '頭痛' + h + '日・支障' + i + '日';
    const chronic = h >= F.chronicDays, byH = F.frequentDays > 0 && h >= F.frequentDays, byI = F.impactDays > 0 && i >= F.impactDays;
    eq(hasCard(an, 'freq_chronic'), chronic, tag + ' → 月の半分以上');
    if (chronic && hasCard(an, 'freq_chronic')) eq(Array.from(cardOf(an, 'freq_chronic').facts), [factOf('freq_chronic', { n: h })], tag + ' の「月の半分以上」の「記録から」');
    eq(hasCard(an, 'freq_prevent'), !chronic && (byH || byI), tag + ' → 予防の相談');
    if (!chronic && (byH || byI) && hasCard(an, 'freq_prevent')) {
      eq(Array.from(cardOf(an, 'freq_prevent').facts), [].concat(byH ? [put(FP.factHeadache, pv({ n: h }))] : [], byI ? [put(FP.factImpact, pv({ n: i }))] : []), tag + ' の「記録から」');
      eq(Array.from(cardOf(an, 'freq_prevent').tips), tipsOf('freq_prevent'), tag + ' の「できること」');
    }
    /* 薬の記録がないつらい日：頭痛が月の半分以上あるときは出さない。日数が maxSumDays 以上で、予防の相談が出ているときも出さない */
    const unt = (U.minPain > 0 && 1 >= U.minPain) ? h : (U.minImpact > 0 && 1 >= U.minImpact ? i : 0);
    const untCard = U.minDays > 0 && !chronic && unt >= U.minDays && (unt < U.maxSumDays ? true : !(byH || byI));
    eq([an.summary.headache, an.windows[0].impactAny, an.windows[0].untreated], [h, i, unt], tag + ' の数え方');
    eq(hasCard(an, 'untreated'), untCard, tag + ' → 薬の記録がないつらい日');
    if (untCard && hasCard(an, 'untreated')) eq([Array.from(cardOf(an, 'untreated').facts), Array.from(cardOf(an, 'untreated').tips)], [[factOf('untreated', { n: unt })], tipsOf('untreated', { n: unt })], tag + ' の「薬の記録がないつらい日」の文');
  }
});

/* ============ 5b. 予防の治療の相談（支障の日数 × 薬を飲んだ日数 × 薬の種類） ============ */
group('予防の相談：支障のあった日数 × 薬を飲んだ日数 × 薬の種類', () => {
  const F = A.frequency, FP = A.cards.freq_prevent;
  ['gepant', 'triptan', 'simple', 'combo', 'ditan', 'kampo', 'prevent', 'other'].forEach(id => {
    const c = H.classById(id);
    for (let m = 0; m <= 16; m++) for (let i = 0; i <= 4; i++) for (const extra of [0, 4]) {
      const b = builder(TODAY);
      for (let j = 0; j < m; j++) b.set(j, { p: [0, 1, 0], i: j < i ? 1 : 0, m: [[sampleName(c), '13:00', null]] });
      for (let j = 0; j < extra; j++) b.set(m + j, { p: [0, 1, 0], i: 0 });      // 薬を飲まなかった頭痛の日
      for (let j = m; j < i; j++) b.set(20 + j, { p: [0, 0, 0], i: 1 });           // 支障だけあった日（薬の日数より多いとき）
      b.set(26, { p: [0, 0, 0], m: [['五苓散', '', null]] }).set(27, { p: [0, 0, 0], m: [['ナウゼリン', '', null]] });   // 頭痛薬に数えない薬だけの日
      const an = run(b);
      const level = c.countTowardMoh && m > 0 ? stateOracle(m, c.limitDays, c.cautionDays, [0, 0]) : 'ok';
      const h = m + extra, chronic = h >= CHRONIC, high = RANK[level] >= RANK.over, acuteDays = c.acute ? m : 0;
      const byHeadache = F.frequentDays > 0 && h >= F.frequentDays;
      const byImpact = F.impactDays > 0 && i >= F.impactDays, byMeds = level === 'ok' && A.moh.manyDays > 0 && acuteDays >= A.moh.manyDays;
      const exp = !chronic && !high && (byHeadache || byImpact || byMeds), tag = id + ' 薬' + m + '日・支障' + i + '日・ほかの頭痛' + extra + '日';
      eq(hasCard(an, 'freq_prevent'), exp, tag + ' → 予防の相談');
      if (exp && hasCard(an, 'freq_prevent')) eq(Array.from(cardOf(an, 'freq_prevent').facts), [].concat(byHeadache ? [put(FP.factHeadache, pv({ n: h }))] : [], byImpact ? [put(FP.factImpact, pv({ n: i }))] : [], byMeds ? [put(FP.factMeds, pv({ n: acuteDays }))] : []), tag + ' の「記録から」');
      eq(an.summary.medDays, acuteDays, tag + ' のまとめの「頭痛薬を飲んだ日」');
    }
  });
  /* 0＝使わない、の設定（設定を一時的に書き換えて確かめる）：頭痛が1日だけの記録では、どちらの基準を0にしても出さない */
  const one = () => { const b = builder(TODAY); b.set(0, { p: [0, 1, 0] }); return run(b.fill(0, P - 1)); };
  ok(!hasCard(one(), 'freq_prevent'), '頭痛が1日だけの記録では「予防の相談」を出さない');
  withConfig(F, { frequentDays: 0 }, () => ok(!hasCard(one(), 'freq_prevent'), '頭痛の日数の基準を0にすると、頭痛の日数では「予防の相談」を出さない'));
  withConfig(A.moh, { manyDays: 0 }, () => ok(!hasCard(one(), 'freq_prevent'), '薬の日数の基準を0にすると、薬の日数では「予防の相談」を出さない'));
  withConfig(F, { impactDays: 0, frequentDays: 0 }, () => {                           // 頭痛の日数の基準も止めて、支障の基準だけを見る
    ok(!hasCard(one(), 'freq_prevent'), '支障の日数の基準を0にすると、支障の日数では「予防の相談」を出さない');
    const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(j, { p: [0, 1, 0], i: 2 });
    ok(!hasCard(run(b.fill(0, P - 1)), 'freq_prevent'), '支障の日数の基準を0にすると、支障のあった日が5日あっても出さない');
  });
  /* いちばん小さい数字（1日）の設定でも、その数字どおりに出す（設定を一時的に書き換えて確かめる） */
  withConfig(F, { frequentDays: 1 }, () => ok(hasCard(one(), 'freq_prevent'), '頭痛の日数の基準を1にすると、頭痛が1日で「予防の相談」を出す'));
  withConfig(A.moh, { manyDays: 1 }, () => {
    const b = builder(TODAY); b.set(0, { p: [0, 1, 0], m: [['ロキソニン', '13:00', null]] });
    ok(hasCard(run(b.fill(0, P - 1)), 'freq_prevent'), '薬の日数の基準を1にすると、頭痛薬を飲んだ日が1日で「予防の相談」を出す');
  });
});

/* ============ 6. 薬の記録がないつらい日 ============ */
group('薬の記録がないつらい日：痛みの強さ × 支障 × 薬を飲んだ日数 × 薬の種類', () => {
  const range = n => Array.from({ length: n + 1 }, (_, i) => i);
  const sweep = (label, small) => {                                                  // small＝基準を変えた確認用（組み合わせをしぼる）
    const U = A.untreated;
    (small ? ['triptan', 'kampo'] : ['triptan', 'gepant', 'simple', 'kampo']).forEach(id => {
      const c = H.classById(id);
      for (const u of (small ? [0, 2, 3, 4, 5] : range(5))) for (const t of (small ? [0, 1, 2, 3, 5, 6, 7, 8, 12] : range(12))) for (const pain of [1, 2, 3]) for (const imp of [null, 0, 1, 2]) {
        const b = builder(TODAY);
        let k = 0;
        for (let j = 0; j < u; j++) b.set(k++, { p: [0, pain, 0], i: imp });
        for (let j = 0; j < t; j++) b.set(k++, { p: [0, 2, 0], i: 1, m: [[sampleName(c), '13:00', null]] });
        const an = run(b);
        const level = c.countTowardMoh && t > 0 ? stateOracle(t, c.limitDays, c.cautionDays, [0, 0]) : 'ok';
        const counts = (U.minPain > 0 && pain >= U.minPain) || (U.minImpact > 0 && imp != null && imp >= U.minImpact);
        const cnt = counts ? u : 0, acuteDays = c.acute ? t : 0, chronic = u + t >= CHRONIC;
        /* 予防の相談のカードが出るか（ここでは、日数から直接数える）。日数の合計が多くても、予防の相談が出ないときは、このカードを出す */
        const FQ = A.frequency, impDays = (imp != null && imp >= 1 ? u : 0) + t;
        const prevent = !chronic && RANK[level] < RANK.over && ((FQ.frequentDays > 0 && u + t >= FQ.frequentDays) || (FQ.impactDays > 0 && impDays >= FQ.impactDays) || (level === 'ok' && A.moh.manyDays > 0 && acuteDays >= A.moh.manyDays));
        const exp = U.minDays > 0 && level === 'ok' && !chronic && cnt >= U.minDays && (acuteDays + cnt >= U.maxSumDays ? !prevent : true);
        eq(hasCard(an, 'freq_prevent'), prevent, label + id + ' 薬なし' + u + '日（痛み' + pain + '・支障' + imp + '）・薬' + t + '日 → 予防の相談');
        const tag = label + id + ' 薬なし' + u + '日（痛み' + pain + '・支障' + imp + '）・薬' + t + '日';
        eq(an.windows[0].untreated, cnt, tag + ' の数え方');
        eq(hasCard(an, 'untreated'), exp, tag + ' のカード');
        if (exp && hasCard(an, 'untreated')) eq(view(an).find(x => x.id === 'untreated'), { id: 'untreated', title: A.cards.untreated.title, facts: [factOf('untreated', { n: cnt })], tips: tipsOf('untreated', { n: cnt }) }, tag + ' の文');
      }
    });
  };
  sweep('', false);
  /* 基準の数字を変えても、その数字どおりに数える（設定を一時的に書き換えて確かめる） */
  [{ minPain: 0 }, { minImpact: 0 }, { minPain: 1 }, { minPain: 2 }, { minImpact: 2 }, { minDays: 0 }, { minDays: 1 }, { minDays: 4 }, { maxSumDays: 99 }, { maxSumDays: 5 }].forEach(patch => withConfig(A.untreated, patch, () => sweep(JSON.stringify(patch) + ' ', true)));
  /* 頭痛のない日は、支障があっても数えない。薬の記録がある日は、どの薬でも数えない */
  const b1 = builder(TODAY); for (let j = 0; j < 5; j++) b1.set(j, { p: [0, 0, 0], i: 2 });
  eq(run(b1).windows[0].untreated, 0, '頭痛のない日は数えない');
  /* つらい日が多くても、予防の相談のカードが出ないときは、このカードを出す（どちらの案内も出ない、ということがないように） */
  {
    const mk = (n, imp, fill) => { const b = builder(TODAY); for (let j = 0; j < n; j++) b.set(j * 3, { p: [0, 3, 0], i: imp }); if (fill) b.fill(0, P - 1); return run(b); };
    const U0 = A.untreated, FQ = A.frequency, n = U0.maxSumDays;
    if (U0.minDays > 0 && U0.minPain > 0 && U0.minPain <= 3 && n >= U0.minDays && n < FQ.frequentDays && n < CHRONIC && n * 3 < P) {
      const a = mk(n, null, true);
      eq([hasCard(a, 'untreated'), hasCard(a, 'freq_prevent')], [true, false], '薬の記録がないつらい日が' + n + '日（支障の記録なし）：予防の相談が出ないので、このカードを出す');
      eq(cardOf(a, 'untreated') && Array.from(cardOf(a, 'untreated').facts), [factOf('untreated', { n })], 'そのときの「記録から」');
      if (FQ.impactDays > 0 && n >= FQ.impactDays) { const c = mk(n, 1, true); eq([hasCard(c, 'untreated'), hasCard(c, 'freq_prevent')], [false, true], '同じ日数で、支障の記録があるとき：予防の相談を出し、このカードは出さない'); }
    }
  }
  /* 薬を飲んだ日数だけで、予防の相談が出るとき（頭痛の日数・支障の日数の基準には当たらない）：このときも、予防の相談を優先して、このカードは出さない。
     薬を飲んだ日を「頭痛なし・支障なし」にして、薬の日数 × 薬の記録がないつらい日 を総当たりする（期待は、設定の数字から別に計算する） */
  ['gepant', 'triptan', 'kampo'].forEach(id => {
    const c = clsOf(id), U0 = A.untreated, FQ = A.frequency;
    for (let t = 0; t <= 12; t++) for (let u = 0; u <= 3; u++) for (const imp of [null, 0]) {
      const b = builder(TODAY);
      for (let j = 0; j < t; j++) b.set(j, { p: [0, 0, 0], i: 0, m: [[sampleName(c), '08:00', null]] });
      for (let j = 0; j < u; j++) b.set(t + 2 * j, { p: [0, TOP, 0], i: imp });
      const an = run(b);
      const level = c.countTowardMoh && t > 0 ? stateOracle(t, c.limitDays, c.cautionDays, [0, 0]) : 'ok';
      const cnt = U0.minPain > 0 && TOP >= U0.minPain ? u : 0, acuteDays = c.acute ? t : 0, chronic = u >= CHRONIC;
      const byMeds = level === 'ok' && A.moh.manyDays > 0 && acuteDays >= A.moh.manyDays;
      const prevent = !chronic && RANK[level] < RANK.over && ((FQ.frequentDays > 0 && u >= FQ.frequentDays) || byMeds);
      const exp = U0.minDays > 0 && level === 'ok' && !chronic && cnt >= U0.minDays && (acuteDays + cnt >= U0.maxSumDays ? !prevent : true);
      const tag = id + ' 頭痛のない日に薬' + t + '日・薬なしのつらい日' + u + '日（支障' + imp + '）';
      eq([an.summary.headache, an.windows[0].impactAny, an.summary.medDays, an.windows[0].untreated], [u, 0, acuteDays, cnt], tag + ' の数え方');
      eq([hasCard(an, 'freq_prevent'), hasCard(an, 'untreated')], [prevent, exp], tag + ' → [予防の相談, このカード]');
      eq(view(an), cardsOracle(b.days, TODAY, {}), tag + '（別の計算と同じ）');
    }
  });
  /* はっきりした例（期待を直接書く。初期値のときだけ確認）：ゲパントを頭痛のない日に10日、薬の記録がない強い頭痛が2日 → 予防の相談だけを出す。ゲパントが9日なら、このカードを出す */
  if (clsOf('gepant') && clsOf('gepant').acute && !clsOf('gepant').countTowardMoh && A.moh.manyDays === 10 && A.untreated.minDays === 2 && A.untreated.minPain === 3 && A.untreated.maxSumDays === 8 && A.frequency.frequentDays === 10 && A.frequency.impactDays === 3 && CHRONIC === 15 && P === 30) {
    const mk = t => { const b = builder(TODAY); for (let j = 0; j < t; j++) b.set(j * 2, { p: [0, 0, 0], i: 0, m: [['ナルティーク', '08:00', null]] }); b.set(21, { p: [0, 3, 0], i: null }).set(25, { p: [0, 3, 0], i: null }); return ids(run(b.fill(0, P - 1))); };
    eq([mk(10), mk(9)], [['freq_prevent'], ['untreated']], '薬を飲んだ日数だけで予防の相談が出るとき：このカードは出さない（9日なら、このカードを出す）');
  }
  /* 頭痛の日数の基準（frequency.frequentDays）を0にすると、頭痛の日が多くても、日数では予防の相談が出ない。
     そのときは、合計が maxSumDays 以上でも、このカードが出る（設定どうしのつながり） */
  {
    const U0 = A.untreated, n = CHRONIC - 1;
    const mk0 = () => { const b = builder(TODAY); for (let j = 0; j < n; j++) b.set(j * 2, { p: [0, 3, 0], i: null }); return run(b.fill(0, P - 1)); };
    if (U0.minDays > 0 && U0.minPain > 0 && U0.minPain <= 3 && n >= U0.minDays && n >= U0.maxSumDays && A.frequency.frequentDays > 0 && n >= A.frequency.frequentDays && (n - 1) * 2 < P) {
      eq([hasCard(mk0(), 'untreated'), hasCard(mk0(), 'freq_prevent')], [false, true], '薬の記録がないつらい日が' + n + '日（支障の記録なし）：初期の基準では、予防の相談だけを出す');
      withConfig(A.frequency, { frequentDays: 0 }, () => {
        const a = mk0();
        eq([hasCard(a, 'untreated'), hasCard(a, 'freq_prevent')], [true, false], '頭痛の日数の基準を0にすると、同じ記録で、このカードが出る');
        eq(cardOf(a, 'untreated') && Array.from(cardOf(a, 'untreated').facts), [factOf('untreated', { n })], 'そのときの「記録から」');
      });
    }
  }
  const b2 = builder(TODAY); for (let j = 0; j < 5; j++) b2.set(j, { p: [0, 3, 0], i: 2, m: [['ナウゼリン', '', null]] });
  eq(run(b2).windows[0].untreated, 0, '薬の記録がある日は数えない');
  const b4 = builder(TODAY); for (let j = 0; j < 5; j++) b4.set(j, { p: [null, null, null], i: 2 });
  eq(run(b4).windows[0].untreated, 0, '痛みの強さが入っていない日は数えない');
  /* 直近の期間より前の日は数えない */
  const b3 = builder(TODAY); for (let j = 0; j < 5; j++) b3.set(P + j, { p: [0, 3, 0], i: 2 });
  ok(!hasCard(run(b3), 'untreated'), '前の期間の日は出さない');
  /* 薬の日数に注意が出ているときは出さない（日数の合計の決まりを外しても同じ） */
  withConfig(A.untreated, { maxSumDays: 99 }, () => {
    const T = clsOf('triptan'), mkb = t => { const b = builder(TODAY); for (let j = 0; j < 3; j++) b.set(j, { p: [0, 3, 0], i: 2 }); for (let j = 0; j < t; j++) b.set(3 + j, { p: [0, 2, 0], m: [['トリプタン', '13:00', null]] }); return b; };
    const near = T.cautionDays > 0 ? T.cautionDays : T.limitDays;
    eq([hasCard(run(mkb(near - 1)), 'untreated'), hasCard(run(mkb(near)), 'untreated'), hasCard(run(mkb(T.limitDays)), 'untreated')], [A.untreated.minDays > 0 && A.untreated.minDays <= 3, false, false], '薬の日数に注意が出ているときは出さない');
  });
});

/* ============ 7. 薬ごとの効き目 ============ */
group('薬ごとの効き目（○ △ × の回数、名前ごと、期間、名前のゆれ、できることの出し分け）', () => {
  const E = A.effect, EP = A.cards.effect_poor, EG = A.cards.effect_good, L = E.lookbackDays, S = clsOf('simple'), T = clsOf('triptan');
  const headP = put(EP.fact, pv({ days: L })), headG = put(EG.fact, pv({ days: L }));
  const R3 = Math.max(3, E.minRated), R4 = Math.max(4, E.minRated);                 // 効き目の表示に要る回数を変えても、同じ確認ができるようにする
  const tNotOk = n => stateOracle(n, T.limitDays, T.cautionDays, [0, 0]) !== 'ok';
  /* (a) 1つの薬：○ △ × の回数の総当たり（飲んだ日が多いときは「できること」の1番目が入れ替わる） */
  for (let g = 0; g <= 6; g++) for (let s = 0; s <= 6; s++) for (let n = 0; n <= 6; n++) for (const unr of [0, 2]) {
    const b = builder(TODAY);
    let k = 0;
    const add = (e, cnt) => { for (let j = 0; j < cnt; j++) b.set(k++, { p: [0, 1, 0], m: [['カロナール', '13:00', e]] }); };
    add('good', g); add('some', s); add('none', n); add(null, unr);
    const an = run(b), rated = g + s + n, tag = '効き目 ○' + g + ' △' + s + ' ×' + n + '（記録なし' + unr + '）';
    const poor = effPoor(g, rated), good = rated >= E.minRated && !poor, notOk = stateOracle(k, S.limitDays, S.cautionDays, [0, 0]) !== 'ok';
    eq(hasCard(an, 'effect_poor'), poor, tag + ' → 効きにくい');
    eq(hasCard(an, 'effect_good'), good, tag + ' → よく効く');
    if (poor && hasCard(an, 'effect_poor')) eq(view(an).find(x => x.id === 'effect_poor'), { id: 'effect_poor', title: EP.title, facts: [headP, effLine('カロナール', rated, g)], tips: effTips(notOk, false) }, tag + ' の文');
    if (good && hasCard(an, 'effect_good')) eq(view(an).find(x => x.id === 'effect_good'), { id: 'effect_good', title: EG.title, facts: [headG, effLine('カロナール', rated, g)], tips: (notOk ? EG.tipsOveruse : []).concat(EG.tips) }, tag + ' の文');
    const e = an.effect.find(x => x.name === 'カロナール');
    if (rated > 0) eq(e && [e.good, e.some, e.none, e.rated], [g, s, n, rated], tag + ' の数え方'); else ok(!e, tag + ' は効き目の記録なし');
  }
  /* (b) 2つの薬：薬ごとに見て、効きにくい薬だけを「記録から」に出す */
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
    if ((pA || pB) && hasCard(an, 'effect_poor')) { eq(Array.from(cardOf(an, 'effect_poor').facts), [headP].concat(pA ? [effLine('ロキソニン', rA, gA)] : [], pB ? [effLine('トリプタン', rB, gB)] : []), tag + ' の「記録から」'); eq(Array.from(cardOf(an, 'effect_poor').tips), effTips(false, false), tag + ' の「できること」'); }
    if (!(pA || pB) && (okA || okB) && hasCard(an, 'effect_good')) eq(Array.from(cardOf(an, 'effect_good').facts), [headG].concat(okA ? [effLine('ロキソニン', rA, gA)] : [], okB ? [effLine('トリプタン', rB, gB)] : []), tag + ' の「記録から」');
  })));
  /* (c) 見る期間（直近 lookbackDays 日）の境目 */
  for (let inside = 0; inside <= 4; inside++) for (let outside = 0; outside <= 4; outside++) {
    const b = builder(TODAY);
    for (let j = 0; j < inside; j++) b.set(L - 1 - j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] });
    for (let j = 0; j < outside; j++) b.set(L + j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] });
    const an = run(b);
    eq(hasCard(an, 'effect_poor'), inside >= E.minRated, '期間の内側' + inside + '回・外側' + outside + '回');
    eq(an.effect.map(e => [e.name, e.rated]), inside ? [['トリプタン', inside]] : [], '期間の内側' + inside + '回・外側' + outside + '回 の数え方');
  }
  /* 今日より先の日付の記録は数えない */
  { const b = builder(TODAY); for (let j = 1; j <= 3; j++) b.set(-j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] }); const an = run(b); eq([an.effect.length, hasCard(an, 'effect_poor')], [0, false], '今日より先の日付の効き目は数えない'); }
  /* (d) 名前のゆれ（全角・半角・ひらがな・空白・中点・のばす音）は同じ薬として数え、いちばん新しい書き方で表示する */
  [[['ろきそにん', 'ﾛｷｿﾆﾝ', 'ロキ ソニン', 'ロキ・ソニン', 'ロキソニン'], 'ロキソニン'], [['カロナ-ル', 'カロナ－ル', 'カロナ―ル', 'かろなーる', 'カロナール'], 'カロナール'], [['EVE', 'ｅｖｅ', 'Eve'], 'Eve']].forEach(([list, shown]) => {
    const b = builder(TODAY);
    list.forEach((nm, j) => b.set(10 - j, { p: [0, 2, 0], m: [[nm, '13:00', 'none']] }));
    const an = run(b);
    eq(an.effect.length, 1, '名前のゆれをまとめる（' + shown + '）');
    eq(hasCard(an, 'effect_poor') && cardOf(an, 'effect_poor').facts[1], effPoor(0, list.length) ? effLine(shown, list.length, 0) : false, '名前のゆれ：表示する名前と回数（' + shown + '）');
  });
  /* (e) 吐き気の記録があるときだけ、吐き気止めの相談を2番目に足す（頭痛のあった日の吐き気を、すべての期間で見る） */
  [[null, false], [5, true], [P * 3 - 1, true], [P * 3, false]].forEach(([off, expTip]) => {
    const b = builder(TODAY);
    for (let j = 0; j < R3; j++) b.set(j === 5 ? R3 : j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] });
    if (off != null) b.set(off, { p: [0, 2, 0], sym: ['nausea'] });
    const c = cardOf(run(b), 'effect_poor');
    eq(c && Array.from(c.tips), effTips(tNotOk(R3), expTip), '吐き気の記録（' + off + '日前）と吐き気止めの案内');
  });
  const b5 = builder(TODAY); for (let j = 0; j < R3; j++) b5.set(j === 5 ? R3 : j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] }); b5.set(5, { p: [0, 0, 0], sym: ['nausea'] });
  eq(Array.from((cardOf(run(b5), 'effect_poor') || { tips: [] }).tips), effTips(tNotOk(R3), false), '頭痛のない日の吐き気は数えない');
  /* (f) 漢方薬・吐き気止め・予防の薬（頭痛のときに飲む薬に入れていない種類）は、効き目の表示に入れない */
  [['五苓散', 'none'], ['ナウゼリン', 'none'], ['五苓散', 'good'], ['ナウゼリン', 'good'], ['ミグシス', 'none']].forEach(([nm, e]) => {
    const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(j, { p: [0, 2, 0], m: [[nm, '13:00', e]] });
    const an = run(b);
    ok(!hasCard(an, 'effect_poor') && !hasCard(an, 'effect_good') && an.effect.length === 0, nm + ' の効き目は表示に入れない');
  });
  /* (g) 同じ日に同じ薬を何回か飲んだときは、1回ずつ数える。名前のない薬は「種類がわからない薬」と表示。まとめて書いた名前は1つの薬として数える */
  const b6 = builder(TODAY); b6.set(0, { p: [2, 2, 2], m: Array.from({ length: R3 }, (_, j) => ['トリプタン', pad2(8 + j) + ':00', j === R3 - 1 ? 'some' : 'none']) });
  eq(cardOf(run(b6), 'effect_poor') && cardOf(run(b6), 'effect_poor').facts[1], effLine('トリプタン', R3, 0), '同じ日の' + R3 + '回');
  const b7 = builder(TODAY); for (let j = 0; j < R3; j++) b7.set(j, { p: [0, 2, 0], m: [['', '13:00', 'none']] });
  eq(cardOf(run(b7), 'effect_poor') && cardOf(run(b7), 'effect_poor').facts[1], effLine(A.unknownClass.label, R3, 0), '名前のない薬');
  const b8 = builder(TODAY); for (let j = 0; j < R3; j++) b8.set(j, { p: [0, 2, 0], m: [['ロキソニン、ナウゼリン', '13:00', 'none'], ['constructor', '13:00', 'good']] });
  eq(Array.from((cardOf(run(b8), 'effect_poor') || { facts: [] }).facts), [headP, effLine('ロキソニン、ナウゼリン', R3, 0)], 'まとめて書いた名前の効き目');
  eq(run(b8).effect.map(e => [e.name, e.good, e.rated, e.poor]), [['ロキソニン、ナウゼリン', 0, R3, true], ['constructor', R3, R3, false]], '効き目の一覧（記録の中の文字をそのまま目印にしてもこわれない）');
  /* 効き目の欄に、決まった3つ以外の文字が入っていても数えない */
  const b9 = builder(TODAY); for (let j = 0; j < 4; j++) b9.set(j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'maybe']] });
  eq(run(b9).effect.length, 0, '決まった3つ以外の効き目は数えない');
  /* (h) 効きにくい薬があり、飲むのが遅めの日もあるときは、「記録から」に1行足す（遅めのカードは別には出さない） */
  const lp = Math.max(1, A.late.minPain || 1);
  for (let late = 0; late <= 4; late++) {
    const b = builder(TODAY);
    for (let j = 0; j < R4; j++) b.set(j, { p: [lp, 0, 0], m: [['トリプタン', j < late ? '23:30' : '00:10', 'none']] });
    const an = run(b), isLate = hm(A.late.slotEnd.am) != null && hm('23:30') >= hm(A.late.slotEnd.am) + A.late.gapHours * 60, shown = isLate && A.late.minDays > 0 && late >= A.late.minDays;
    eq(Array.from((cardOf(an, 'effect_poor') || { facts: [] }).facts), [headP, effLine('トリプタン', R4, 0)].concat(shown ? [put(EP.factLate, pv({ hours: A.late.gapHours, n: late }))] : []), '効きにくい＋遅め' + late + '日 の「記録から」');
    ok(!hasCard(an, 'late_intake'), '効きにくいカードがあるときは、遅めのカードを別に出さない');
  }
  /* (i) 薬の日数に注意が出ているときは、「できること」の1番目を「飲む日が多いこととの関係」の文に替える */
  for (let n = R3; n <= Math.max(12, R3 + 2); n++) for (const nausea of [false, true]) {
    const b = builder(TODAY);
    for (let j = 0; j < n; j++) b.set(j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']], sym: nausea && j === 0 ? ['nausea'] : [] });
    const notOk = stateOracle(n, T.limitDays, T.cautionDays, [0, 0]) !== 'ok';
    eq(Array.from((cardOf(run(b), 'effect_poor') || { tips: [] }).tips), effTips(notOk, nausea), 'トリプタン' + n + '日（吐き気' + nausea + '）の「できること」');
  }
  eq(effTips(true, true), [EP.tipOveruse, EP.tipNausea].concat(EP.tips.slice(1)), '「できること」の並び（別計算の確認）');
});

/* ============ 8. 飲むのが遅めだった日 ============ */
group('飲むのが遅めだった日（痛みの時間帯 × 痛みの強さ × 飲んだ時刻）', () => {
  const pains = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [2, 2, 0], [0, 3, 3], [1, 0, 2], [1, 2, 0], [2, 0, 0], [0, 2, 0], [0, 0, 2], [3, 1, 1], [null, 2, 0], [1, 1, 3]];
  const sweep = (label, small) => {                                                  // small＝基準を変えた確認用（組み合わせをしぼる）
    const LT = A.late, lateMin = Math.max(1, LT.minPain || 1);
    pains.forEach(p => { for (let hr = 0; hr < 24; hr++) for (const mm of (small ? [hr % 2 ? '59' : '00'] : ['00', '59'])) for (const cnt of (small ? [2, 3] : [1, 2, 3])) {
      const b = builder(TODAY), time = pad2(hr) + ':' + mm;
      for (let j = 0; j < cnt; j++) b.set(j, { p, m: [['カロナール', time, null], ['カロナール', '23:59', null]] });
      const an = run(b), tag = label + '痛み' + p.join('') + ' 服用' + time + ' ×' + cnt;
      const first = SLOTS[p.findIndex(v => v != null && v >= lateMin)], end = first ? hm(LT.slotEnd[first]) : null;
      const late = end != null && hm(time) >= end + LT.gapHours * 60, shown = late && LT.minDays > 0 && cnt >= LT.minDays;
      eq(an.windows[0].lateDays, late ? cnt : 0, tag + ' の遅めの日数');
      eq(hasCard(an, 'late_intake'), shown, tag + ' のカード');
      if (shown && hasCard(an, 'late_intake')) eq(view(an).find(x => x.id === 'late_intake'), { id: 'late_intake', title: A.cards.late_intake.title, facts: [factOf('late_intake', { hours: LT.gapHours, n: cnt })], tips: tipsOf('late_intake', { hours: LT.gapHours, n: cnt }) }, tag + ' の文');
    } });
  };
  sweep('', false);
  [{ minPain: 0 }, { minPain: 1 }, { minPain: 3 }, { gapHours: 0 }, { gapHours: 5 }, { minDays: 0 }, { minDays: 1 }, { minDays: 3 }, { slotEnd: { am: '11:00', pm: '17:30', night: '23:00' } }].forEach(patch => withConfig(A.late, patch, () => sweep(JSON.stringify(patch) + ' ', true)));
  const lp = Math.max(1, A.late.minPain || 1), lateTime = '23:30', isLate = hm(A.late.slotEnd.am) != null && hm(lateTime) >= hm(A.late.slotEnd.am) + A.late.gapHours * 60;
  const five = meds => { const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(j, { p: [lp, lp, lp], m: meds }); return run(b).windows[0].lateDays; };
  const yes = isLate ? 5 : 0;
  eq(five([['カロナール', lateTime, null]]), yes, '時刻のある頭痛薬（遅め）');
  /* 時刻の記録がない頭痛薬がある日は、どれが最初かわからないので数えない（時刻が正しくない場合も同じ） */
  eq(five([['カロナール', '', null]]), 0, '時刻なしは数えない');
  eq(five([['カロナール', lateTime, null], ['トリプタン', '', null]]), 0, '時刻のない頭痛薬がある日は数えない');
  eq(five([['カロナール', '25:99', null]]), 0, '正しくない時刻（25:99）は時刻なしと同じ');
  eq(five([['カロナール', lateTime, null], ['トリプタン', '24:00', null]]), 0, '正しくない時刻（24:00）の頭痛薬がある日は数えない');
  eq(five([['カロナール', lateTime, null], ['トリプタン', 'あとで', null]]), 0, '時刻でない文字の頭痛薬がある日は数えない');
  /* 時刻の形（時:分、00:00〜23:59）に合わない文字は、時刻なしと同じ */
  ['23:60', 'x23:30', '23:30x', '023:30', '23:3', '2330', ' 23:30', '23:30 ', '-1:30', '23:30:00'].forEach(bad => eq(five([['カロナール', bad, null]]), 0, '正しくない時刻（' + bad + '）は時刻なしと同じ'));
  /* 時が1けたの時刻（9:05）は、時刻として読む（設定を一時的に書き換えて、午前の終わりを早くして確かめる） */
  withConfig(A.late, { slotEnd: { am: '05:00', pm: '18:00' }, gapHours: 3, minPain: lp }, () => { eq(five([['カロナール', '9:05', null]]), 5, '時が1けたの時刻（9:05）'); eq(five([['カロナール', '7:59', null]]), 0, '時が1けたの時刻（7:59 は基準より前）'); });
  /* 漢方薬・吐き気止めの時刻は見ない（頭痛のときに飲む薬の、その日はじめての時刻を見る） */
  eq(five([['五苓散', lateTime, null]]), 0, '漢方薬の時刻は見ない');
  eq(five([['ナウゼリン', '00:10', null], ['トリプタン', lateTime, null]]), yes, '吐き気止めを先に飲んでいても、頭痛薬の時刻で見る');
  eq(five([['五苓散', '', null], ['トリプタン', lateTime, null]]), yes, '時刻のない漢方薬があっても、頭痛薬の時刻で見る');
  eq(five([['プリンペラン ロキソニン', lateTime, null]]), yes, 'まとめて書いた名前も、頭痛薬として時刻を見る');
  eq(five([['トリプタン', lateTime, null], ['カロナール', '00:10', null]]), 0, 'その日はじめての頭痛薬が早ければ数えない');
  /* 薬の日数に注意が出ているとき、頭痛の日が月の半分以上のときは、「遅め」のカードは出さない（受診・予防の相談を優先する）。
     トリプタンの記録があるときだけ、トリプタンの文を足す（初期値のときだけ確認） */
  { const TR = clsOf('triptan'), F = A.frequency, LI = A.cards.late_intake;
    if (isLate && A.late.minDays >= 1 && A.late.minDays <= 3 && TR.cautionDays === 8 && TR.limitDays === 10 && F.chronicDays === 15 && lp <= 2) {
      /* mkLate(薬を飲んだ日数, 頭痛の日数, 薬の名前, 前の期間に飲んだ薬)：はじめの3日だけ、飲むのが遅め */
      const mkLate = (medDays, hdDays, med, prevMed) => { const b = builder(TODAY);
        for (let j = 0; j < hdDays; j++) b.set(j, { p: [lp, lp, lp], m: j < medDays ? [[med, j < 3 ? lateTime : '00:10', null]] : [] });
        if (prevMed) b.set(P + 2, { p: [0, 1, 0], m: [[prevMed, '13:00', null]] });
        return run(b); };
      const lateCard = an => { const c = view(an).find(x => x.id === 'late_intake'); return c ? c.tips : null; };
      const fact3 = [factOf('late_intake', { hours: A.late.gapHours, n: 3 })];
      { const an = mkLate(7, 7, 'トリプタン'); eq([an.moh.level, lateCard(an)], ['ok', LI.tips.concat(LI.tipsTriptan)], '遅め：トリプタン7日（目安より少ない）なら出す。トリプタンの文も足す');
        eq(Array.from(cardOf(an, 'late_intake').facts), fact3, '遅め：トリプタン7日の「記録から」'); }
      { const an = mkLate(8, 8, 'トリプタン'); eq([an.moh.level, lateCard(an), hasCard(an, 'moh_approach')], ['approach', null, true], '遅め：トリプタン8日（目安に近い）のときは出さない'); }
      { const an = mkLate(10, 10, 'トリプタン'); eq([an.moh.level, lateCard(an), hasCard(an, 'moh_over')], ['over', null, true], '遅め：トリプタン10日（目安以上）のときは出さない'); }
      { const an = mkLate(3, 14, 'カロナール'); eq([an.moh.level, hasCard(an, 'freq_chronic'), lateCard(an)], ['ok', false, LI.tips], '遅め：頭痛14日・カロナール3日なら出す（トリプタンの文は足さない）'); }
      { const an = mkLate(3, 15, 'カロナール'); eq([an.moh.level, hasCard(an, 'freq_chronic'), lateCard(an)], ['ok', true, null], '遅め：頭痛が月の半分以上（15日）のときは出さない'); }
      { const an = mkLate(3, 5, 'カロナール', 'トリプタン'); eq(lateCard(an), LI.tips.concat(LI.tipsTriptan), '遅め：前の期間にトリプタンの記録があれば、トリプタンの文を足す'); }
      { const an = mkLate(3, 5, 'カロナール', 'ロキソニン'); eq(lateCard(an), LI.tips, '遅め：トリプタンの記録がなければ、トリプタンの文は足さない'); }
      ok(Array.isArray(LI.tipsTriptan) && LI.tipsTriptan.length >= 1 && LI.tipsTriptan.every(t => LI.tips.indexOf(t) < 0), '遅め：トリプタンの文が、いつもの文と別にあること');
    }
  }
  /* 直近の期間より前の日は数えない */
  { const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(P + j, { p: [lp, lp, lp], m: [['カロナール', lateTime, null]] }); const an = run(b); eq([an.windows[0].lateDays, an.windows[1].lateDays, hasCard(an, 'late_intake')], [0, yes, false], '前の期間の遅めの日は出さない'); }
});

/* ============ 9. 前の期間とのくらべ ============ */
group('前の' + P + '日とのくらべ（増えた・減った：日数の差と、記録した日に対する割合）', () => {
  const TR = A.trend, recs = [P, TR.minRecorded, TR.minRecorded - 1, Math.min(P, TR.minRecorded + 5)].filter((v, i, a) => v >= 0 && a.indexOf(v) === i);
  recs.forEach(rec0 => recs.forEach(rec1 => {
    for (let a = 0; a <= Math.min(13, rec1); a++) for (let c = 0; c <= Math.min(13, rec0); c++) {
      const b = builder(TODAY);
      for (let j = 0; j < rec0; j++) b.set(j, { p: [0, j < c ? 1 : 0, 0] });
      for (let j = 0; j < rec1; j++) b.set(P + j, { p: [0, j < a ? 1 : 0, 0] });
      const an = run(b), can = rec0 >= TR.minRecorded && rec1 >= TR.minRecorded, tag = '前' + a + '/' + rec1 + '日→今' + c + '/' + rec0 + '日';
      const up = can && c - a >= TR.up && c / rec0 > a / rec1, down = can && a - c >= TR.down && c / rec0 < a / rec1;
      eq(hasCard(an, 'trend_up'), up, tag + ' 増えた');
      eq(hasCard(an, 'trend_down'), down, tag + ' 減った');
      if (up && hasCard(an, 'trend_up')) eq(view(an).find(x => x.id === 'trend_up'), { id: 'trend_up', title: put(A.cards.trend_up.title, pv()), facts: [factOf('trend_up', { prev: a, n: c })], tips: tipsOf('trend_up') }, tag + ' の「増えた」の文');
      if (down && hasCard(an, 'trend_down')) eq(view(an).find(x => x.id === 'trend_down'), { id: 'trend_down', title: put(A.cards.trend_down.title, pv()), facts: [factOf('trend_down', { prev: a, n: c })], tips: A.cards.trend_down.tips }, tag + ' の「減った」の文');
      /* まとめの「前の期間」：記録が minRecorded 日以上あるときだけ出す */
      eq(an.summary.prev, rec1 >= TR.minRecorded ? { recorded: rec1, headache: a, medDays: 0 } : null, tag + ' のまとめの「前の期間」');
      eq([an.summary.from, an.summary.to, an.summary.recorded, an.summary.headache], [addDays(TODAY, -(P - 1)), TODAY, rec0, c], tag + ' のまとめ');
    }
  }));
  /* 日数は増えていても、記録した日に対する割合が増えていなければ知らせない（はっきりした例。初期値のときだけ確認） */
  if (P === 30 && TR.minRecorded === 20 && TR.up === 3 && TR.down === 3) {
    const mk = (hd0, rec0, hd1, rec1) => { const b = builder(TODAY); for (let j = 0; j < rec0; j++) b.set(j, { p: [0, j < hd0 ? 1 : 0, 0] }); for (let j = 0; j < rec1; j++) b.set(P + j, { p: [0, j < hd1 ? 1 : 0, 0] }); const an = run(b); return [hasCard(an, 'trend_up'), hasCard(an, 'trend_down')]; };
    eq(mk(9, 30, 6, 20), [false, false], '6/20日 → 9/30日（割合は同じ）');
    eq(mk(9, 30, 6, 21), [true, false], '6/21日 → 9/30日（割合も増えた）');
    eq(mk(6, 20, 9, 30), [false, false], '9/30日 → 6/20日（割合は同じ）');
    eq(mk(6, 21, 9, 30), [false, true], '9/30日 → 6/21日（割合も減った）');
    eq(mk(16, 29, 11, 20), [true, false], '11/20日 → 16/29日（割合がわずかに増えた）');
    eq(mk(11, 20, 16, 29), [false, true], '16/29日 → 11/20日（割合がわずかに減った）');
    eq(mk(8, 30, 5, 30), [true, false], '5日 → 8日');
    eq(mk(7, 30, 5, 30), [false, false], '5日 → 7日（差が2日）');
    eq(mk(8, 30, 5, 19), [false, false], '前の期間の記録が19日');
  }
  /* 「注意」「医師に相談」のカードが一緒に出ているときは、「このまま続けましょう」とは書かない */
  { const TD = A.cards.trend_down;
    const b1 = builder(TODAY); for (let j = 0; j < 3; j++) b1.set(j, { p: [0, 2, 0], i: 2 }); for (let j = 0; j < 8; j++) b1.set(P + j, { p: [0, 1, 0] }); b1.fill(0, 2 * P - 1);
    const a1 = run(b1); ok(hasCard(a1, 'trend_down'), '減った＋注意：「減った」が出る');
    if (hasCard(a1, 'trend_down')) eq(Array.from(cardOf(a1, 'trend_down').tips), a1.cards.some(c => c.level === 'alert' || c.level === 'caution') ? TD.tipsCaution : TD.tips, '減った＋注意のときの「できること」');
    const b2 = builder(TODAY); for (let j = 0; j < CHRONIC; j++) b2.set(j, { p: [0, 1, 0] }); for (let j = 0; j < Math.min(P, CHRONIC + TR.down + 1); j++) b2.set(P + j, { p: [0, 1, 0] }); b2.fill(0, 2 * P - 1);
    const a2 = run(b2); eq([hasCard(a2, 'freq_chronic'), hasCard(a2, 'trend_down') && Array.from(cardOf(a2, 'trend_down').tips)], [true, TD.tipsCaution], '減った＋「月の半分以上」のときの「できること」');
    const b3 = builder(TODAY); for (let j = 0; j < 2; j++) b3.set(j, { p: [0, 1, 0] }); for (let j = 0; j < 2 + TR.down; j++) b3.set(P + j, { p: [0, 1, 0] }); b3.fill(0, 2 * P - 1);
    const a3 = run(b3); eq(hasCard(a3, 'trend_down') && Array.from(cardOf(a3, 'trend_down').tips), TD.tips, '減っただけのときの「できること」'); }
});

/* ============ 10. きっかけ ============ */
group('きっかけ（' + O.triggers.length + '種類 × 日数3通りの総当たり＋基準の1日前）', () => {
  const T = O.triggers, n = T.length, MC = A.trigger.minCount, vals = [0, MC, MC + 2], combos = Math.pow(vals.length, n), maxD = MC + 2;
  const list = [];
  for (let code = 0; code < combos; code++) {
    const cnt = []; let x = code;
    for (let i = 0; i < n; i++) { cnt.push(vals[x % vals.length]); x = Math.floor(x / vals.length); }
    list.push(cnt);
  }
  /* 基準の1日前（minCount−1日）は出さない：1つだけの場合と、ほかのきっかけが基準ちょうど・基準より多い場合 */
  for (let i = 0; i < n; i++) for (const other of [0, MC, MC + 2]) for (let j = 0; j < n; j++) { if (other && j === i) continue; const cnt = T.map(() => 0); cnt[i] = Math.max(0, MC - 1); if (other) cnt[j] = other; list.push(cnt); if (!other) break; }
  list.forEach(cnt => {
    const b = builder(TODAY);
    for (let d = 0; d < maxD; d++) b.set(d, { p: [0, 1, 0], trig: T.filter((t, i) => cnt[i] > d).map(t => t.id) });
    const an = run(b);
    const exp = T.map((t, i) => ({ t, n: cnt[i], i })).filter(e => MC > 0 && e.n >= MC && A.triggerTips[e.t.id]).sort((p, q) => q.n - p.n || p.i - q.i).slice(0, A.trigger.maxCards);
    eq(view(an).filter(c => c.id.indexOf('trigger_') === 0), exp.map(e => ({ id: 'trigger_' + e.t.id, title: put(A.cards.trigger.title, pv({ name: e.t.label, n: e.n })), facts: [put(A.cards.trigger.fact, pv({ name: e.t.label, n: e.n }))], tips: A.triggerTips[e.t.id] })), 'きっかけ ' + cnt.join(''));
  });
  /* 頭痛のない日・痛みが入っていない日・前の期間に選んだきっかけは数えない */
  const b = builder(TODAY); for (let d = 0; d < 5; d++) b.set(d, { p: [0, 0, 0], trig: ['stress'] });
  ok(!hasCard(run(b), 'trigger_stress'), '頭痛のない日のきっかけは数えない');
  const bn = builder(TODAY); for (let d = 0; d < 5; d++) bn.set(d, { p: [null, null, null], trig: ['stress'] });
  ok(!hasCard(run(bn), 'trigger_stress'), '痛みが入っていない日のきっかけは数えない');
  const bp = builder(TODAY); for (let d = 0; d < 5; d++) bp.set(P + d, { p: [0, 2, 0], trig: ['stress'] });
  ok(!hasCard(run(bp), 'trigger_stress'), '前の期間のきっかけは数えない');
  const bi = builder(TODAY); for (let d = 0; d < MC; d++) bi.set(P - 1 - d, { p: [0, 2, 0], trig: ['stress'] });
  if (MC > 0 && A.trigger.maxCards > 0) ok(hasCard(run(bi), 'trigger_stress'), '期間のいちばん古い日も数える');
  /* 基準を0にすると、きっかけのカードは出さない（設定を一時的に書き換えて確かめる） */
  withConfig(A.trigger, { minCount: 0 }, () => {
    const b0 = builder(TODAY); for (let d = 0; d < 5; d++) b0.set(d, { p: [0, 1, 0], trig: [T[0].id] });
    eq(view(run(b0)).filter(c => c.id.indexOf('trigger_') === 0), [], '基準を0にすると、きっかけのカードを出さない');
    ok(H.allCards().every(c => c.id.indexOf('trigger_') !== 0 || c.title.length > 0), '基準を0にしても、確認用の表示はこわれない');
  });
  /* 基準を1日にしても、選んでいないきっかけは出さない（設定を一時的に書き換えて確かめる） */
  withConfig(A.trigger, { minCount: 1, maxCards: n }, () => {
    const b1 = builder(TODAY); b1.set(0, { p: [0, 1, 0], trig: [T[0].id] });
    eq(view(run(b1)).filter(c => c.id.indexOf('trigger_') === 0).map(c => c.id), A.triggerTips[T[0].id] ? ['trigger_' + T[0].id] : [], '基準を1日にすると、1日選んだきっかけだけを出す');
  });
  /* 「できること」の文がないきっかけは、カードにしない（設定を一時的に書き換えて確かめる）。ほかのきっかけの枠はへらさない */
  if (n >= 3 && A.trigger.maxCards >= 1 && MC > 0) {
    const tipsLess = Object.assign({}, A.triggerTips); delete tipsLess[T[0].id];
    const bt = builder(TODAY);
    for (let d = 0; d < MC + 2; d++) bt.set(d, { p: [0, 1, 0], trig: [T[0].id].concat(d < MC + 1 ? [T[1].id] : [], d < MC ? [T[2].id] : []) });
    const want = [T[1], T[2]].slice(0, A.trigger.maxCards).map(t => 'trigger_' + t.id);
    withConfig(A, { triggerTips: tipsLess }, () => {
      eq(view(run(bt)).filter(x => x.id.indexOf('trigger_') === 0).map(x => x.id), want, '「できること」のないきっかけは出さず、ほかのきっかけを出す');
      const all = H.allCards().map(x => x.id);
      ok(all.indexOf('trigger_' + T[0].id) < 0, '確認用の表示にも、「できること」のないきっかけは出さない');
      ok(all.indexOf('trigger_' + T[1].id) >= 0, '確認用の表示に、ほかのきっかけは出す');
    });
    eq(view(run(bt)).filter(x => x.id.indexOf('trigger_') === 0).map(x => x.id), [T[0], T[1]].slice(0, A.trigger.maxCards).map(t => 'trigger_' + t.id), '設定を戻すと、いちばん多いきっかけから出る');
  }
});

/* ============ 11. 生理の前後 ============ */
group('生理の前後（回数 × 頭痛が重なった回 × ずれ × 間隔 × 始まったばかりの回）', () => {
  const c = A.mens;
  const scenario = (cyc, mask, shift, busy, gap, first) => {
    const b = builder(TODAY), starts = [];
    for (let i = 0; i < cyc; i++) starts.push(first + i * gap);                 // 何日前に始まったか（新しい順）
    starts.forEach((s, i) => {
      for (let d = 0; d < 5; d++) if (s - d >= 0) b.set(s - d, { mens: true });
      if (mask & (1 << i)) { const k = s - shift; if (k >= 0) b.set(k, { p: [0, 1, 0], mens: k <= s && k > s - 5 }); }
    });
    if (busy) for (let k = 0; k < 30; k += 2) { const key = addDays(TODAY, -k); if (!b.days[key] || !b.days[key].menstruation) b.set(k, { p: [0, 1, 0] }); }
    return b.fill(0, c.lookbackDays + 40);
  };
  const sweep = (label, small) => {                                                  // small＝基準を変えた確認用（組み合わせをしぼる）
    for (let cyc = 0; cyc <= 4; cyc++) for (let mask = 0; mask < (1 << cyc); mask++) for (const shift of (small ? [-3, 0, 2] : [-3, -2, -1, 0, 1, 2, 3])) for (const busy of [false, true]) for (const gap of [28, 45]) for (const first of (small ? [10, 0] : [10, 2, 1, 0])) {
      const b = scenario(cyc, mask, shift, busy, gap, first), an = run(b, { showMenstruation: true }), e = mensOracle(b.days, TODAY);
      const tag = label + '生理' + cyc + '回（' + first + '日前から' + gap + '日おき） 重なり' + mask.toString(2) + ' ずれ' + shift + (busy ? ' 頭痛多い' : '');
      eq([an.mens.cycles, an.mens.hits, Array.from(an.mens.starts)], [e.cycles, e.hits, e.starts], tag + ' の数え方');
      ok(Math.abs(an.mens.p - e.p) < 1e-9, tag + ' の偏りの確率  期待=' + e.p + ' 実際=' + an.mens.p);
      eq(hasCard(an, 'mens'), e.show, tag + ' のカード');
      if (e.show && hasCard(an, 'mens')) eq(view(an).find(x => x.id === 'mens'), { id: 'mens', title: A.cards.mens.title, facts: [factOf('mens', { cycles: e.cycles, hits: e.hits, before: c.daysBefore, until: c.daysAfterStart + 1 })], tips: A.cards.mens.tips }, tag + ' の文');
      if (shift === 0 && gap === 28) { const off = run(b, { showMenstruation: false }); ok(off.mens === null && !hasCard(off, 'mens'), tag + '（生理の欄オフ）'); }
    }
  };
  sweep('', false);
  /* 偏りの確率の決まりを外しても、回数の決まりどおりに出る（設定を一時的に書き換えて確かめる） */
  [{ alpha: 1 }, { alpha: 1, minHits: 1, minCycles: 1 }, { alpha: 1, minHits: 3, minCycles: 3 }, { alpha: 1, minHits: 1, minCycles: 3 }, { lookbackDays: 60 }, { daysBefore: 0, daysAfterStart: 0 }, { alpha: 0 }].forEach(patch => withConfig(A.mens, patch, () => sweep(JSON.stringify(patch) + ' ', true)));
  /* 回数の決まり（minCycles）は、重なった回数の決まり（minHits）とは別に効く：2回とも重なっても、3回そろうまでは出さない */
  withConfig(c, { alpha: 1, minHits: 1, minCycles: 3 }, () => {
    const an2 = run(scenario(2, 3, 0, false, 28, 10), { showMenstruation: true }), an3 = run(scenario(3, 7, 0, false, 28, 10), { showMenstruation: true });
    eq([an2.mens.cycles, an2.mens.hits, hasCard(an2, 'mens')], [2, 2, false], '生理：回数が基準に届かないときは、重なっていても出さない');
    eq([an3.mens.cycles, an3.mens.hits, hasCard(an3, 'mens')], [3, 3, true], '生理：回数が基準に届けば出す');
  });
  /* 偏りの確率が、基準（alpha）とちょうど同じときは出す。少しでも大きければ出さない（設定を一時的に書き換えて確かめる） */
  { const b = scenario(3, 7, 0, false, 28, 10), p0 = run(b, { showMenstruation: true }).mens.p;
    ok(p0 > 0 && p0 < 1, '確認の前提：生理の偏りの確率が0と1の間（実際=' + p0 + '）');
    withConfig(c, { alpha: p0 }, () => ok(hasCard(run(b, { showMenstruation: true }), 'mens'), '生理：偏りの確率が基準とちょうど同じなら出す'));
    withConfig(c, { alpha: p0 * 0.999999 }, () => ok(!hasCard(run(b, { showMenstruation: true }), 'mens'), '生理：偏りの確率が基準より少しでも大きければ出さない')); }
  /* はっきりした例（期待を直接書く。初期値のときだけ確認）。r(始まった日, 頭痛の日) → [回数, 重なった回数, カード] */
  if (c.lookbackDays === 100 && c.daysBefore === 2 && c.daysAfterStart === 2 && c.minCycleDays === 21 && c.minCycles === 2 && c.minHits === 2 && c.alpha === 0.05) {
    const r = (starts, heads) => {
      const b = builder(TODAY);
      starts.forEach(s => { for (let d = 0; d < 5; d++) if (s - d >= 0) b.set(s - d, { mens: true }); });
      heads.forEach(k => { const old = b.days[addDays(TODAY, -k)]; b.set(k, { p: [0, 2, 0], mens: !!(old && old.menstruation) }); });
      const an = run(b.fill(0, 140));
      return [an.mens.cycles, an.mens.hits, hasCard(an, 'mens')];
    };
    eq(r([10, 38, 66], [10, 38]), [3, 2, true], '3回のうち2回で重なる');
    eq(r([10, 38, 66], [10]), [3, 1, false], '3回のうち1回だけ');
    eq(r([10, 38, 66], [12, 40, 68]), [3, 3, true], '始まる2日前の頭痛は数える');
    eq(r([10, 38, 66], [13, 41, 69]), [3, 0, false], '始まる3日前の頭痛は数えない');
    eq(r([10, 38, 66], [8, 36, 64]), [3, 3, true], '3日目の頭痛は数える');
    eq(r([10, 38, 66], [7, 35, 63]), [3, 0, false], '4日目の頭痛は数えない');
    eq(r([0, 28, 56, 84], [28, 56, 84]), [3, 3, true], '今日始まった回（頭痛なし）は、まだ数えない');
    eq(r([1, 29, 57, 85], [29, 57, 85]), [3, 3, true], '昨日始まった回（頭痛なし）は、まだ数えない');
    eq(r([0, 28, 56, 84], [0, 28]), [3, 2, true], '今日始まった回に頭痛があれば、数える');
    eq(r([2, 30, 58, 86], [30, 58]), [3, 2, true], '3日目まで記録が終わった回は、頭痛がなくても数える');
    eq(r([15, 43, 99], [15, 43, 99]), [3, 3, true], '99日前に始まった回は数える');
    eq(r([15, 43, 100], [15, 43, 100]), [2, 2, true], '100日前に始まった回は数えない');
    eq(r([10, 38, 66, 94], [94]), [3, 0, false], '新しい3回だけを見る');
    eq(r([10, 38, 66], Array.from({ length: 140 }, (_, k) => k)), [3, 3, false], '毎日頭痛があるときは、重なっていても出さない');
    eq(r([10], [10]), [1, 1, false], '1回だけでは出さない');
    eq(r([0, 28, 56], [-1, 28]), [2, 1, false], '今日より先の日付の頭痛は、重なりに数えない');
    eq(r([0, 28, 56], [-1, 28, 56]), [2, 2, true], '今日より先の日付の記録があっても、ほかの回は数える');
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
  const starts = b => Array.from(H.mensStarts(b.days, TODAY));
  ok(MIN >= 2, 'minCycleDays が小さすぎます');
  /* (1) きちんと付けた記録：周期が minCycleDays 日以上なら、始まりはそのまま見つかる */
  [MIN, 24, 28, 35, 40].forEach(L => [1, 3, 5, 7].forEach(D => {
    eq(starts(build(L, D)), firstDays(L).map(key), '周期' + L + '日・' + D + '日間');
    eq(startsOracle(build(L, D).days, TODAY), firstDays(L).map(key), '周期' + L + '日・' + D + '日間（別計算の確認）');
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
    eq(Array.from(an.mens.starts), firstDays(L).filter(k => k <= c.lookbackDays - 1).slice(-3).map(key), '周期' + L + '日：分析に使う回');
  });
  /* (8) 途中の出血があっても、「生理の前後」の重なりは本当の始まりで数える */
  for (let s = 8; s < MIN; s++) {
    const b = build(28, 5, (bb, st) => { mark(bb, st - s); bb.days[key(st - s)].pain = { am: 0, pm: 2, night: 0 }; });   // 途中の出血の日に頭痛
    b.fill(0, 200);
    const an = run(b);
    eq([an.mens.cycles, an.mens.hits], [3, 0], '途中の出血（' + s + '日後）の日の頭痛は、生理の前後に数えない');
    ok(!hasCard(an, 'mens'), '途中の出血（' + s + '日後）だけでは生理のカードを出さない');
  }
  /* (9) 月や年、うるう年、夏時間の切り替えをまたいでも、日数の数え方は変わらない */
  ['2026-03-10', '2026-11-03', '2027-01-05', '2028-03-01', '2026-10-06', '2026-04-27'].forEach(t => {
    const b = builder(t); [MIN + 2, 2 * MIN + 2].forEach(s => b.set(s, { mens: true })); b.set(2, { mens: true });
    eq(Array.from(H.mensStarts(b.days, t)), [2 * MIN + 2, MIN + 2, 2].map(k => addDays(t, -k)), 'ちょうど minCycleDays 日おき（今日＝' + t + '）');
    const b2 = builder(t); [MIN + 1, 2 * MIN].forEach(s => b2.set(s, { mens: true })); b2.set(2, { mens: true });
    eq(Array.from(H.mensStarts(b2.days, t)), [2 * MIN, 2].map(k => addDays(t, -k)), 'minCycleDays より1日短い間隔（今日＝' + t + '）');
  });
});

/* ============ 12. 土日 ============ */
group('土日と平日（頭痛のあった日数の組み合わせ・見る期間の境目）', () => {
  const sweep = label => {
    const c = A.weekend, we = [], wd = [];
    for (let k = 0; k < c.lookbackDays; k++) { const w = dowOf(addDays(TODAY, -k)); (w === 0 || w === 6 ? we : wd).push(k); }
    for (let a = 0; a <= we.length; a += 1) for (let d = 0; d <= wd.length; d += 3) for (const rec of ['full', 'weekendOnly']) {
      const b = builder(TODAY);
      we.slice(0, a).forEach(k => b.set(k, { p: [0, 1, 0] }));
      wd.slice(0, d).forEach(k => b.set(k, { p: [0, 1, 0] }));
      if (rec === 'full') b.fill(0, c.lookbackDays - 1); else we.forEach(k => { if (!b.days[addDays(TODAY, -k)]) b.set(k, {}); });
      for (let k = c.lookbackDays; k < c.lookbackDays + 9; k++) b.set(k, { p: [0, 2, 0] });        // 見る期間より前の日（頭痛あり）は数えない
      const an = run(b), tag = label + '土日' + a + '/' + we.length + ' 平日' + d + (rec === 'full' ? '/' + wd.length : '（平日は頭痛の日だけ記録）');
      const wr = we.length, dr = rec === 'full' ? wd.length : d;
      const pval = tailOracle(a, a + d, wr / (wr + dr));
      const exp = wr >= c.minWeekendRecorded && dr >= c.minWeekdayRecorded && a >= c.minWeekendHeadache && (a / wr) >= c.ratio * (d / dr) && pval <= c.alpha;
      eq([an.weekend.wr, an.weekend.wh, an.weekend.dr, an.weekend.dh], [wr, a, dr, d], tag + ' の数え方');
      ok(Math.abs(an.weekend.p - pval) < 1e-9, tag + ' の偏りの確率');
      eq(hasCard(an, 'weekend'), exp, tag + ' のカード');
      if (exp && hasCard(an, 'weekend')) eq(view(an).find(x => x.id === 'weekend'), { id: 'weekend', title: A.cards.weekend.title, facts: [factOf('weekend', { days: c.lookbackDays, wr, wh: a, dr, dh: d })], tips: A.cards.weekend.tips }, tag + ' の文');
    }
  };
  sweep('');
  /* 偏りの確率の決まりを外すと、割合の決まり（ratio 倍以上）どおりに出る。数字を変えても、その数字どおり */
  [{ alpha: 1 }, { alpha: 1, ratio: 1 }, { alpha: 1, ratio: 3 }, { alpha: 1, minWeekendHeadache: 6 }, { alpha: 1, minWeekendRecorded: 99 }, { alpha: 1, minWeekdayRecorded: 20 }, { lookbackDays: 28 }, { alpha: 0 }].forEach(patch => withConfig(A.weekend, patch, () => sweep(JSON.stringify(patch) + ' ')));
  eq(run(builder(TODAY)).weekend.p, 1, '記録がないときの、土日の偏りの確率は1');
  const c = A.weekend, we = [], wd = [];
  for (let k = 0; k < c.lookbackDays; k++) { const w = dowOf(addDays(TODAY, -k)); (w === 0 || w === 6 ? we : wd).push(k); }
  /* 偏りの確率が、基準（alpha）とちょうど同じときは出す。少しでも大きければ出さない（設定を一時的に書き換えて確かめる） */
  { const b = builder(TODAY); we.forEach(k => b.set(k, { p: [0, 1, 0] })); b.fill(0, c.lookbackDays - 1);
    const p0 = run(b).weekend.p;
    ok(p0 > 0 && p0 < 1, '確認の前提：土日の偏りの確率が0と1の間（実際=' + p0 + '）');
    withConfig(c, { alpha: p0 }, () => ok(hasCard(run(b), 'weekend'), '土日：偏りの確率が基準とちょうど同じなら出す'));
    withConfig(c, { alpha: p0 * 0.999999 }, () => ok(!hasCard(run(b), 'weekend'), '土日：偏りの確率が基準より少しでも大きければ出さない')); }
  /* 土日と平日の「記録した日数」が同じときも、偏りの確率を計算する */
  { const b = builder(TODAY), wh = we.length - 2;
    we.forEach((k, i) => b.set(k, { p: [0, i < wh ? 1 : 0, 0] }));                       // 土日はすべて記録（頭痛は2日をのぞく全部）
    wd.slice(0, we.length).forEach((k, i) => b.set(k, { p: [0, i < 1 ? 1 : 0, 0] }));     // 平日は、土日と同じ日数だけ記録（頭痛は1日）
    const an = run(b), pe = tailOracle(wh, wh + 1, 0.5);
    eq([an.weekend.wr, an.weekend.dr, an.weekend.wh, an.weekend.dh], [we.length, we.length, wh, 1], '土日と平日の記録が同じ日数のときの数え方');
    ok(Math.abs(an.weekend.p - pe) < 1e-9, '土日と平日の記録が同じ日数のときの偏りの確率  期待=' + pe + ' 実際=' + an.weekend.p);
    eq(hasCard(an, 'weekend'), we.length >= c.minWeekendRecorded && we.length >= c.minWeekdayRecorded && wh >= c.minWeekendHeadache && wh >= c.ratio && pe <= c.alpha, '土日と平日の記録が同じ日数のときのカード'); }
});

/* ============ 12b. 偶然かどうかの計算 ============ */
group('偏りの確率の計算（二項分布）', () => {
  for (let n = 0; n <= 40; n += 1) for (let k = 0; k <= n + 1; k++) for (const p of [0, 0.05, 0.15, 0.283, 0.5, 0.9, 1]) {
    const a = H.binomTail(k, n, p), e = (p <= 0 ? (k <= 0 ? 1 : 0) : p >= 1 ? (k <= n ? 1 : 0) : tailOracle(k, n, p));
    ok(Math.abs(a - e) < 1e-9, '二項分布 k=' + k + ' n=' + n + ' p=' + p + ' 期待=' + e + ' 実際=' + a);
  }
  /* 回数が多くても、けた落ちやけたあふれをしない（わかっている性質で確かめる） */
  [200, 1001, 2001, 5000].forEach(n => {
    const half = H.binomTail(Math.ceil((n + 1) / 2), n, 0.5);
    if (n % 2) ok(Math.abs(half - 0.5) < 1e-9, '回数' + n + '：半分より多い確率は0.5（実際=' + half + '）'); else ok(half > 0.4 && half < 0.5, '回数' + n + '：半分より多い確率は0.5より少し小さい（実際=' + half + '）');
    [0.1, 0.283, 0.7].forEach(p => {
      const k = Math.round(n * p);
      const up = H.binomTail(k, n, p), down = H.binomTail(n - k + 1, n, 1 - p);
      ok(Math.abs(up + down - 1) < 1e-9, '回数' + n + ' 割合' + p + '：上側と下側を足すと1（実際=' + (up + down) + '）');
      ok(up > 0.4 && up < 0.6, '回数' + n + ' 割合' + p + '：平均のあたりの確率は0.5に近い（実際=' + up + '）');
      ok(H.binomTail(k + 1, n, p) <= up && H.binomTail(k - 1, n, p) >= up, '回数' + n + ' 割合' + p + '：回数が多いほど確率は小さい');
    });
    eq([H.binomTail(0, n, 0.3), H.binomTail(n + 1, n, 0.3)], [1, 0], '回数' + n + '：はしの値');
    ok(Math.abs(H.binomTail(n, n, 0.999) - Math.pow(0.999, n)) < 1e-9, '回数' + n + '：すべて当たる確率');
  });
});

/* ============ 13. 朝から ============ */
group('午前から始まる頭痛（新しく始まった日だけを数える）', () => {
  const M = A.morning, L = M.lookbackDays;
  const sweepMorning = label => { for (let a = 0; a <= 9; a++) for (let o = 0; o <= 6; o++) for (const cont of [0, 3]) {
    const b = builder(TODAY);
    let k = 0;                                                                         // 1日おきに置く（前の日は記録なし）
    for (let j = 0; j < a; j++) { b.set(k, { p: [1, j % 2, 0] }); k += 2; }             // 午前から始まった日
    for (let j = 0; j < o; j++) { b.set(k, { p: [0, j % 2 ? 1 : 0, j % 2 ? 0 : 1] }); k += 2; }   // 午後・夜から始まった日
    for (let j = 0; j < cont; j++) { b.set(k + 1, { p: [0, 0, 2] }); b.set(k, { p: [2, 1, 0] }); k += 3; }   // 前の日の夜から続いている日（午前から痛いが、数えない）
    const an = run(b), onset = a + o + cont, pExp = tailOracle(a, onset, M.baseRate), exp = M.minDays > 0 && a >= M.minDays && onset > 0 && a / onset >= M.ratio && pExp <= M.alpha;
    const tag = label + '午前から' + a + '日 / そのほか' + o + '日 / 前の夜から続き' + cont + '日';
    eq([an.morning.onset, an.morning.am], [onset, a], tag + ' の数え方');
    ok(Math.abs(an.morning.p - pExp) < 1e-9, tag + ' の偏りの確率  期待=' + pExp + ' 実際=' + an.morning.p);
    eq(hasCard(an, 'morning'), exp, tag + ' のカード');
    if (exp && hasCard(an, 'morning')) eq(view(an).find(x => x.id === 'morning'), { id: 'morning', title: A.cards.morning.title, facts: [factOf('morning', { days: L, hd: onset, n: a })], tips: A.cards.morning.tips }, tag + ' の文');
  } };
  sweepMorning('');
  /* 基準を変えても、決まりどおりに出る（設定を一時的に書き換えて確かめる）：偶然の確認を外す／もとの割合を3分の1とみる／日数・割合の基準を変える */
  [{ alpha: 1 }, { baseRate: 1 / 3 }, { alpha: 1, minDays: 2, ratio: 0.5 }, { minDays: 7, ratio: 0.9 }, { alpha: 0.01 }, { alpha: 0 }, { alpha: 1, minDays: 0, ratio: 0.5 }].forEach(patch => withConfig(M, patch, () => sweepMorning(JSON.stringify(patch) + ' ')));
  /* はっきりした例（期待を直接書く。初期値のときだけ確認）。m(午前から, そのほか) → カードが出るか */
  if (M.minDays === 5 && M.ratio === 0.7 && M.baseRate === 0.5 && M.alpha === 0.05) {
    const mk = (a, o) => { const b = builder(TODAY); let k = 0; for (let j = 0; j < a; j++) { b.set(k, { p: [1, 0, 0] }); k += 2; } for (let j = 0; j < o; j++) { b.set(k, { p: [0, 1, 0] }); k += 2; } return b; };
    const m = (a, o) => hasCard(run(mk(a, o)), 'morning');
    eq([m(4, 0), m(5, 0), m(5, 1), m(5, 2), m(6, 1), m(7, 1), m(8, 2), m(9, 1), m(9, 2), m(9, 3), m(10, 3), m(11, 3), m(11, 4), m(14, 6), m(15, 5)],
       [false, true, false, false, false, true, false, true, true, false, true, true, false, false, true], '午前からの日数と、そのほかの日数の組み合わせ');
    /* 偏りの確率が、基準（alpha）とちょうど同じときは出す。少しでも大きければ出さない */
    const p78 = run(mk(7, 1)).morning.p;                                           // 計算部分が出した確率そのもの（基準とちょうど同じにするため）
    ok(Math.abs(p78 - tailOracle(7, 8, 0.5)) < 1e-12 && p78 > 0 && p78 < 1, '確認の前提：8日のうち7日の偏りの確率（実際=' + p78 + '）');
    withConfig(M, { alpha: p78 }, () => ok(m(7, 1), '午前：偏りの確率が基準とちょうど同じなら出す'));
    withConfig(M, { alpha: p78 * 0.999999 }, () => ok(!m(7, 1), '午前：偏りの確率が基準より少しでも大きければ出さない'));
  }
  /* 前の日の記録の形：夜が「なし」または空欄なら新しい頭痛、夜に痛みがあれば続き */
  [[0, true], [null, true], [1, false], [3, false]].forEach(([night, counted]) => {
    const b = builder(TODAY); b.set(1, { p: [0, 0, night] }); b.set(0, { p: [1, 0, 0] });
    eq(run(b).morning.am, counted ? 1 : 0, '前の日の夜＝' + night + ' のとき');
  });
  /* 午前の欄が空で、午後から痛みがある日は「午前から」に数えない */
  { const b = builder(TODAY); b.set(0, { p: [null, 2, 0] }); eq([run(b).morning.onset, run(b).morning.am], [1, 0], '午前の欄が空の日'); }
  /* 見る期間の境目（ちょうど lookbackDays 日前の日は数えない） */
  for (let inside = 0; inside <= 6; inside++) {
    const b = builder(TODAY);
    for (let j = 0; j < inside; j++) b.set(L - 1 - j * 2, { p: [1, 0, 0] });
    b.set(L, { p: [1, 0, 0] });
    for (let j = 0; j < 6; j++) b.set(L + 2 + j * 2, { p: [1, 0, 0] });
    eq([run(b).morning.onset, run(b).morning.am], [inside, inside], '期間の内側' + inside + '日（外側の7日は数えない）');
  }
});

/* ============ 14. 痛み方・症状 ============ */
group('頭痛のときの過ごし方・前兆（痛み方 × 症状 × 強さ）', () => {
  const AT = A.attack;
  const types = [null, 'throb', 'tight', 'other'], syms = [[], ['nausea'], ['photo'], ['phono'], ['aura'], ['dizzy'], ['nausea', 'photo', 'phono']];
  types.forEach(t => syms.forEach(sy => [0, 1, 2, 3].forEach(pain => { for (let n = 0; n <= 4; n++) {
    const b = builder(TODAY);
    for (let j = 0; j < n; j++) b.set(j * 2, { p: [0, pain, 0], type: t, sym: sy });
    const an = run(b);
    const sign = sy.some(s => ['nausea', 'photo', 'phono', 'aura'].indexOf(s) >= 0);
    const mig = pain >= 1 && (sign || (t === 'throb' && pain >= AT.throbMinPain));
    const tth = pain >= 1 && !mig && t === 'tight' && pain <= AT.tightMaxPain;
    const aura = sy.indexOf('aura') >= 0 && n >= 1;                                    // 前兆は、頭痛のない日の記録も数える
    const tag = '痛み方' + t + ' 症状' + sy.join('+') + ' 強さ' + pain + ' ×' + n;
    eq(view(an).filter(c => c.id.indexOf('attack_') === 0), [].concat(
      mig && AT.minDays > 0 && n >= AT.minDays ? [{ id: 'attack_migraine_like', title: A.cards.attack_migraine_like.title, facts: [factOf('attack_migraine_like', { n })], tips: A.cards.attack_migraine_like.tips }] : [],
      tth && AT.minDays > 0 && n >= AT.minDays ? [{ id: 'attack_tension_like', title: A.cards.attack_tension_like.title, facts: [factOf('attack_tension_like', { n })], tips: A.cards.attack_tension_like.tips }] : []), tag + ' の過ごし方のカード');
    eq(hasCard(an, 'aura_note'), aura, tag + ' 前兆');
    if (aura && hasCard(an, 'aura_note')) eq(view(an).find(x => x.id === 'aura_note'), { id: 'aura_note', title: A.cards.aura_note.title, facts: [factOf('aura_note', { n })], tips: A.cards.aura_note.tips }, tag + ' の前兆の文');
    eq([an.windows[0].migLike, an.windows[0].tthLike, an.windows[0].aura], [mig ? n : 0, tth ? n : 0, sy.indexOf('aura') >= 0 ? n : 0], tag + ' の数え方');
  } })));
  /* 基準を0にすると、過ごし方のカードは出さない（設定を一時的に書き換えて確かめる） */
  withConfig(A.attack, { minDays: 0 }, () => {
    const b0 = builder(TODAY); for (let d = 0; d < 4; d++) b0.set(d, { p: [0, 2, 0], type: 'throb' });
    ok(!view(run(b0)).some(c => c.id.indexOf('attack_') === 0), '基準を0にすると、過ごし方のカードを出さない');
    ok(!view(run(builder(TODAY))).some(c => c.id.indexOf('attack_') === 0), '基準を0にすると、記録がなくても過ごし方のカードを出さない');
  });
  /* トリプタンの記録がある方にだけ、飲むタイミングの文を足す（すべての期間で見る） */
  const AU = A.cards.aura_note;
  [[null, null, false], ['トリプタン', 3, true], ['イミグラン', P * 3 - 1, true], ['トリプタン', P * 3, false], ['カロナール', 3, false], ['レイボー', 3, false], ['イミグラン＋ロキソニン', 3, true]].forEach(([nm, off, expTip]) => {
    const b = builder(TODAY);
    b.set(0, { p: [0, 2, 0], sym: ['aura'] });
    if (nm) b.set(off, { p: [0, 2, 0], m: [[nm, '13:00', null]] });
    eq(Array.from(cardOf(run(b), 'aura_note').tips), expTip ? AU.tips.concat(AU.tipsTriptan) : AU.tips, '前兆のカード：' + nm + '（' + off + '日前）のとき');
  });
  /* 前の期間の前兆は数えない */
  { const b = builder(TODAY); b.set(P, { p: [0, 2, 0], sym: ['aura'] }); ok(!hasCard(run(b), 'aura_note'), '前の期間の前兆は出さない'); }
});

/* ============ 15. 記録が少ない・頭痛なし ============ */
group('記録した日数（少ない／頭痛なし）', () => {
  for (let r = 0; r <= P; r++) for (const h of [0, 1]) {
    const b = builder(TODAY);
    for (let j = 0; j < r; j++) b.set(j, { p: [0, j < h ? 1 : 0, 0] });
    b.set(P, { p: [0, 2, 0] }).set(P + 1, {});                                         // 前の期間の記録は数えない
    const an = run(b), hd = Math.min(h, r), few = r < A.minRecordedDays, none = r >= A.minRecordedDays && hd === 0;
    eq(hasCard(an, 'few_records'), few, '記録' + r + '日 → 記録が少ない');
    if (few && hasCard(an, 'few_records')) eq(view(an).find(x => x.id === 'few_records'), { id: 'few_records', title: A.cards.few_records.title, facts: [factOf('few_records', { n: r })], tips: A.cards.few_records.tips }, '記録' + r + '日 の文');
    eq(hasCard(an, 'no_headache'), none, '記録' + r + '日・頭痛' + hd + '日 → 頭痛なし');
    if (none && hasCard(an, 'no_headache')) eq(view(an).find(x => x.id === 'no_headache'), { id: 'no_headache', title: put(A.cards.no_headache.title, pv()), facts: [factOf('no_headache', { n: r })], tips: A.cards.no_headache.tips }, '記録' + r + '日 の「頭痛なし」の文');
    eq([an.summary.recorded, an.summary.headache], [r, hd], 'まとめの記録日数');
  }
  /* 頭痛なし：痛みを記録した日が十分にあり、頭痛・頭痛薬・支障・前兆の記録がどれもないとき */
  const N = A.minRecordedDays;
  const mk = (entered, blank, extra) => { const b = builder(TODAY); let k = 0; for (let j = 0; j < entered; j++) b.set(k++, {}); for (let j = 0; j < blank; j++) b.set(k++, { p: [null, null, null] }); if (extra) b.set(k++, extra); return run(b); };
  for (let blank = 0; blank <= 3; blank++) for (const entered of [N - 1, N, N + 3]) {
    const an = mk(entered, blank), exp = entered >= N;
    eq(hasCard(an, 'no_headache'), exp, '痛みを記録した日' + entered + '日＋痛みの欄が空の日' + blank + '日 → 頭痛なし');
    if (exp && hasCard(an, 'no_headache')) eq(Array.from(cardOf(an, 'no_headache').facts), [factOf('no_headache', { n: entered })], '「頭痛なし」の日数は、痛みを記録した日だけを数える');
    eq(an.windows[0].painEntered, entered, '痛みを記録した日の数え方');
  }
  [[{ p: [0, 0, 0], m: [['トリプタン', '', null]] }, false, '頭痛薬の記録がある'], [{ p: [null, null, null], m: [['カロナール', '', null]] }, false, '痛みの欄が空で頭痛薬の記録がある'],
   [{ p: [0, 0, 0], m: [['五苓散', '', null]] }, true, '漢方薬だけの記録がある'], [{ p: [0, 0, 0], m: [['ミグシス', '', null]] }, true, '予防の薬だけの記録がある'],
   [{ p: [0, 0, 0], i: 1 }, false, '支障の記録がある'], [{ p: [0, 0, 0], i: null }, true, '支障の欄が空'], [{ p: [0, 0, 0], sym: ['aura'] }, false, '前兆の記録がある'],
   [{ p: [0, 0, 0], sym: ['dizzy'], trig: ['stress'] }, true, 'めまい・きっかけだけの記録がある'], [{ p: [0, 1, 0] }, false, '軽い頭痛が1日ある'],
  ].forEach(([extra, exp, label]) => eq(hasCard(mk(N + 2, 0, extra), 'no_headache'), exp, label + ' → 頭痛なし'));
});

/* ============ 15b. 痛みの強さが入っていない日 ============ */
group('薬の記録だけで、痛みの強さが入っていない日', () => {
  const PM = A.painMissing;
  ['トリプタン', 'ナルティーク', 'なぞの薬', 'ロキソニン、ナウゼリン', '五苓散', 'ナウゼリン', 'ミグシス'].forEach(name => {
    for (let n = 0; n <= 4; n++) for (const others of [0, 5]) {
      const b = builder(TODAY);
      for (let j = 0; j < n; j++) b.set(j, { p: [null, null, null], i: null, m: [[name, '13:00', null]] });
      for (let j = 0; j < others; j++) b.set(10 + j, { p: [0, j % 2 ? 2 : 0, 0], m: [[name, '13:00', null]] });      // 痛みを記録した日（「なし」もふくむ）は数えない
      b.set(P, { p: [null, null, null], m: [[name, '', null]] });                                                     // 前の期間の日は数えない
      const an = run(b), cnt = acuteName(name) ? n : 0, exp = PM.minDays > 0 && cnt >= PM.minDays, tag = '「' + name + '」だけの日' + n + '日（ほかの日' + others + '日）';
      eq(an.windows[0].medNoPain, cnt, tag + ' の数え方');
      eq(hasCard(an, 'pain_missing'), exp, tag + ' のカード');
      if (exp && hasCard(an, 'pain_missing')) eq(view(an).find(x => x.id === 'pain_missing'), { id: 'pain_missing', title: A.cards.pain_missing.title, facts: [factOf('pain_missing', { n: cnt })], tips: A.cards.pain_missing.tips }, tag + ' の文');
      /* 痛みの入っていない日は、頭痛の日には数えない（「医師に見せる」の数え方と同じ）。頭痛薬を飲んだ日には数える */
      eq([an.summary.headache, an.summary.medDays], [Math.floor(others / 2), acuteName(name) ? n + others : 0], tag + ' のまとめ');
    }
  });
  withConfig(A.painMissing, { minDays: 0 }, () => { const b = builder(TODAY); for (let j = 0; j < 5; j++) b.set(j, { p: [null, null, null], m: [['トリプタン', '', null]] }); ok(!hasCard(run(b), 'pain_missing'), 'minDays を 0 にすると出さない'); });
  withConfig(A.painMissing, { minDays: 3 }, () => { const mk = n => { const b = builder(TODAY); for (let j = 0; j < n; j++) b.set(j, { p: [null, null, null], m: [['トリプタン', '', null]] }); return hasCard(run(b), 'pain_missing'); }; eq([mk(2), mk(3)], [false, true], 'minDays を 3 にすると3日から出す'); });
  /* 午前だけ空で、午後に記録がある日は数えない */
  { const b = builder(TODAY); for (let j = 0; j < 3; j++) b.set(j, { p: [null, 0, null], m: [['トリプタン', '', null]] }); eq(run(b).windows[0].medNoPain, 0, '一部の時間帯に記録がある日は数えない'); }
});

/* ============ 15c. 強い頭痛が続いた日 ============ */
group('強い頭痛が続いた日（続いた日数 × いつ終わったか）', () => {
  const SV = A.severe, top = [0, TOP, 0];
  const expectRun = (b, best, tag) => {
    const an = run(b), exp = SV.minRunDays > 0 && best >= SV.minRunDays;
    eq(an.severeRun, best, tag + ' の続いた日数');
    eq(severeOracle(b.days, TODAY), best, tag + ' の続いた日数（別計算の確認）');
    eq(hasCard(an, 'severe_long'), exp, tag + ' のカード');
    if (exp && hasCard(an, 'severe_long')) eq(view(an).find(x => x.id === 'severe_long'), { id: 'severe_long', title: A.cards.severe_long.title, facts: [factOf('severe_long', { n: best })], tips: A.cards.severe_long.tips }, tag + ' の文');
  };
  const sweep = label => {
    for (let len = 0; len <= 8; len++) for (const end of [0, 1, 5, P - 2, P - 1, P, P + 1]) for (const around of ['none', 'mild', 'blank', 'empty']) {
      const b = builder(TODAY);
      for (let j = 0; j < len; j++) b.set(end + j, { p: top });                          // end＝いちばん新しい強い日が何日前か
      const edge = around === 'mild' ? { p: [0, TOP - 1, 0] } : around === 'blank' ? { p: [null, null, null] } : around === 'empty' ? {} : null;
      if (edge) { if (end > 0) b.set(end - 1, edge); b.set(end + len, edge); }
      /* 直近の期間の日で終わる連続だけを数える（期間より前から続いている分も数える） */
      expectRun(b, len > 0 && end < P ? len : 0, label + '強い日' + len + '日（' + end + '日前まで・前後' + around + '）');
    }
  };
  sweep('');
  [{ minRunDays: 0 }, { minRunDays: 1 }, { minRunDays: 3 }, { minRunDays: 7 }].forEach(patch => withConfig(A.severe, patch, () => sweep(JSON.stringify(patch) + ' ')));
  /* 2つの連続があるときは、長いほう。間に軽い日・記録のない日・痛みの欄が空の日があれば、連続は切れる */
  [[{ p: [0, TOP - 1, 0] }, '中くらいの日'], [null, '記録のない日'], [{ p: [null, null, null] }, '痛みの欄が空の日'], [{ p: [0, 0, 0] }, '頭痛のない日']].forEach(([gap, label]) => {
    const b = builder(TODAY);
    for (let j = 0; j < 2; j++) b.set(j, { p: top });
    if (gap) b.set(2, gap);
    for (let j = 0; j < 5; j++) b.set(3 + j, { p: top });
    expectRun(b, 5, '2日＋' + label + '＋5日');
  });
  /* 時間帯のどれか1つでも「強い」なら、強い日 */
  { const b = builder(TODAY); [[TOP, 0, 0], [0, 0, TOP], [1, TOP, null], [TOP, TOP, TOP], [null, null, TOP]].forEach((p, j) => b.set(j, { p })); expectRun(b, 5, '時間帯がちがっても強い日'); }
  /* 薬を飲んでいても、強い日として数える */
  { const b = builder(TODAY); for (let j = 0; j < 4; j++) b.set(j, { p: top, m: [['トリプタン', '09:00', 'good']] }); expectRun(b, 4, '薬を飲んだ強い日'); }
});

/* ============ 16. 見本の例 ============ */
group('見本の例（' + EX.list.length + '件 × 日付を変えて確認）', () => {
  const dates = [TODAY, '2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2027-01-01', '2027-03-01', '2028-02-29', '2028-03-01', '2026-12-31', '2026-03-10', '2026-11-03'];
  const seen = {}, covered = {};
  EX.list.forEach(e => {
    ok(!seen[e.id], '例のidが重複しています: ' + e.id); seen[e.id] = 1;
    ok(/^[a-z0-9-]+$/.test(e.id), '例のidは、半角の英小文字・数字・ハイフンで書いてください: ' + e.id);
    ok(e.title && e.note && Array.isArray(e.expect), '例の説明が足りません: ' + e.id);
    e.expect.forEach(id => { covered[id] = 1; });
    dates.forEach(t => {
      const days = e.build(t).days, an = H.analyze(days, t, { showMenstruation: true });
      eq(ids(an).slice().sort(), Array.from(e.expect).sort(), '例「' + e.title + '」（' + t + '）に出るアドバイス');
      an.cards.forEach(c => checkMeta(c, '例「' + e.title + '」'));
      eq(view(an), cardsOracle(days, t, { showMenstruation: true }), '例「' + e.title + '」（' + t + '）のカードの文（別計算）');
    });
    eq(EX.find(e.id) && EX.find(e.id).id, e.id, '例をidで取り出せる: ' + e.id);
  });
  ok(!EX.find('nai-rei') && !EX.find('') && !EX.find('constructor') && !EX.find('__proto__'), 'ない例のidでは、何も返さない');
  /* 偏りの確率の基準（alpha）を0にすると、生理・土日のカードは出さない。ほかのカードは変わらない（設定を一時的に書き換えて確かめる） */
  [['mens', A.mens], ['weekend', A.weekend]].forEach(pair => {
    let shown = 0;
    EX.list.filter(e => e.expect.indexOf(pair[0]) >= 0).forEach(e => dates.forEach(t => {
      shown++;
      withConfig(pair[1], { alpha: 0 }, () => {
        const an = H.analyze(e.build(t).days, t, { showMenstruation: true });
        eq(ids(an).slice().sort(), Array.from(e.expect).filter(id => id !== pair[0]).sort(), 'alpha を0にすると「' + pair[0] + '」だけ出なくなる：例「' + e.title + '」（' + t + '）');
      });
    }));
    if (pair[1].alpha > 0) ok(shown > 0, 'alpha を0にする確認に使える例がありません: ' + pair[0]);
  });
  /* どのカードも、少なくとも1つの例で確かめていること（きっかけは代表で確認） */
  /* 設定で止めているカード（基準の数字が0）は、例がなくてよい */
  const stopped = { untreated: !(A.untreated.minDays > 0), severe_long: !(A.severe.minRunDays > 0), pain_missing: !(A.painMissing.minDays > 0), late_intake: !(A.late.minDays > 0),
    mens: !(A.mens.alpha > 0), weekend: !(A.weekend.alpha > 0), morning: !(A.morning.minDays > 0 && A.morning.alpha > 0),
    attack_migraine_like: !(A.attack.minDays > 0), attack_tension_like: !(A.attack.minDays > 0),
    freq_prevent: !(A.frequency.frequentDays > 0 || A.frequency.impactDays > 0 || A.moh.manyDays > 0),
    moh_approach: !(A.moh.multiCautionDays > 0 || A.medClasses.concat([A.unknownClass]).some(c => c.countTowardMoh && c.cautionDays > 0)) };
  Object.keys(SPEC).forEach(id => { if (!stopped[id]) ok(!!covered[id], 'どの例にも出てこないカードがあります（例を足してください）: ' + id); });
  if (A.trigger.minCount > 0) ok(Object.keys(covered).some(id => id.indexOf('trigger_') === 0), 'きっかけのカードが出る例がありません');
});

/* ============ 17. でたらめな記録でもこわれないこと ============ */
group('でたらめな記録 ' + FUZZ_N.toLocaleString() + '通り（別計算とすべて一致・こわれない・日数が増えると注意が下がらない）', () => {
  let seed = 12345;
  const rnd = () => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return seed / 0x80000000; };
  const pick = a => a[Math.floor(rnd() * a.length)];
  const names = Array.from(CLS.keys());
  { const keys = names.map(n => H.normalizeName(n)); eq(new Set(keys).size, names.length, 'テストで使う名前は、そろえても別々の名前になる'); }
  const validLevels = ['alert', 'caution', 'info', 'good'], validGroups = ['priority', 'good', 'pattern'];
  const seenCards = {}, seenLevels = {}; let withPrev = 0, multiNames = 0;
  const SPAN = Math.max(3, need) * P + 45;
  for (let it = 0; it < FUZZ_N; it++) {
    /* 1件ごとに、記録のくせ（記録する割合、痛みの多さ、薬の多さなど）を変える */
    const density = pick([1, 1, 0.9, 0.6, 0.3, rnd()]), painRate = pick([0, 0.05, 0.2, 0.5, 0.8, rnd()]), severeRate = pick([0, 0.1, 0.5, 0.95]), blankRate = pick([0, 0, 0.15, 0.6]);
    const medRate = pick([0, 0.1, 0.3, 0.6, 0.9]), mainMed = pick(names), mainRate = pick([0, 0.6, 0.95]), effBias = pick([null, null, 'good', 'none']);
    const impactMode = pick(['zero', 'random', 'random']), symRate = pick([0, 0.1, 0.3]), trigRate = pick([0, 0.2, 0.7]);
    const mensMode = pick(['none', 'random', 'cycle', 'cycle']), cycleLen = 24 + Math.floor(rnd() * 12), cycleAt = Math.floor(rnd() * cycleLen);
    const weekendBias = pick([0, 0, 0.9]), morningOnly = rnd() < 0.2;
    const b = builder(TODAY);
    for (let k = 0; k < SPAN; k++) {
      if (rnd() > density) continue;
      const key = addDays(TODAY, -k), we = [0, 6].indexOf(dowOf(key)) >= 0, phase = (k + cycleAt) % cycleLen, nearMens = mensMode === 'cycle' && (phase <= 2 || phase >= cycleLen - 2);
      const rate = Math.max(painRate, we ? weekendBias : 0, nearMens ? 0.8 : 0);
      const p = [0, 1, 2].map(s => (rnd() < blankRate ? null : (morningOnly && s > 0 ? 0 : (rnd() < rate ? (rnd() < severeRate ? TOP : 1 + Math.floor(rnd() * TOP)) : 0))));
      const meds = [];
      while (rnd() < medRate && meds.length < 4) {
        const t = rnd(), time = t < 0.7 ? pad2(Math.floor(rnd() * 24)) + ':' + pad2(Math.floor(rnd() * 60)) : t < 0.85 ? '' : t < 0.9 ? '25:99' : t < 0.95 ? '7:05' : '23:59';
        meds.push([rnd() < mainRate ? mainMed : pick(names), time, effBias && rnd() < 0.8 ? effBias : pick(['good', 'some', 'none', null, 'maybe'])]);
      }
      b.set(k, { p, i: impactMode === 'zero' ? 0 : pick([null, 0, 0, 1, 2]), m: meds, mens: mensMode === 'random' ? rnd() < 0.15 : (mensMode === 'cycle' ? phase < 5 && rnd() < 0.95 : false),
        type: pick([null, 'throb', 'tight', 'other']), sym: O.symptoms.filter(() => rnd() < symRate).map(s => s.id), trig: O.triggers.filter(() => rnd() < trigRate).map(t => t.id) });
      /* 「効き目」に決まった3つ以外の文字を入れた記録（builder は null に直さないので、そのまま入る） */
    }
    const opts = { showMenstruation: rnd() < 0.85 };
    let an;
    try { an = run(b, opts); } catch (e) { ok(false, '例外が出ました: ' + e.message); continue; }
    const seen = {};
    an.cards.forEach(c => {
      ok(!seen[c.id], 'カードが重複しています: ' + c.id); seen[c.id] = 1;
      seenCards[c.id.indexOf('trigger_') === 0 ? 'trigger' : c.id] = 1; seenLevels[an.moh.level] = 1;
      ok(validLevels.indexOf(c.level) >= 0 && validGroups.indexOf(c.group) >= 0, 'カードの種類が不正です: ' + c.id);
      checkMeta(c, 'でたらめな記録');
      [c.title].concat(Array.from(c.facts), Array.from(c.tips)).forEach(s => ok(typeof s === 'string' && s.length > 0 && !/[{}]|undefined|NaN|null/.test(s), 'カードの文が不正です: ' + c.id + ' / ' + s));
    });
    if (an.summary.prev) withPrev++;
    if (Object.keys(b.days).some(k => b.days[k].meds.some(m => clsNames(m.name).length > 1))) multiNames++;
    /* 出るカードのすべて（順番・見出し・「記録から」・「できること」）が、別計算と一致する */
    eq(view(an), cardsOracle(b.days, TODAY, opts), 'カードの内容（別計算） #' + it);
    /* 途中の数字も、別計算と一致する */
    const M = allMetrics(b.days, TODAY), mo = mohOracle(M);
    M.forEach((m, w) => { const x = an.windows[w];
      eq([x.recorded, x.painEntered, x.headache, x.impactAny, x.acuteDays, x.untreated, x.medNoPain, x.lateDays, x.aura, x.nausea, x.migLike, x.tthLike, x.countedDays, Array.from(x.countedClasses).sort(), classes.map(c => x.classDays[c.id] || 0)],
        [m.rec, m.painIn, m.hd, m.imp, m.acute, m.unt, m.noPain, m.late, m.aura, m.nausea, m.mig, m.tth, m.counted, m.used.slice().sort(), classes.map(c => m.cls[c.id] || 0)], (w + 1) + '番目の期間の数字（別計算） #' + it); });
    eq([an.moh.level, an.moh.items.map(x => [x.id, x.days, x.state]), [an.moh.multi.days, an.moh.multi.classes, an.moh.multi.state]], [mo.level, mo.items, mo.multi], '薬の日数の段階と表の行（別計算） #' + it);
    eq(an.moh.items.map(x => Array.from(x.names)), mo.names, '表の「記録された名前」（別計算） #' + it);
    eq(an.summary, { from: addDays(TODAY, -(P - 1)), to: TODAY, recorded: M[0].rec, headache: M[0].hd, medDays: M[0].acute, prev: M[1].rec >= A.trend.minRecorded ? { recorded: M[1].rec, headache: M[1].hd, medDays: M[1].acute } : null }, 'まとめ（別計算） #' + it);
    const eo = effectOracle(b.days, TODAY);
    eq(an.effect.map(e => [e.name, e.good, e.some, e.none, e.rated, e.poor]), eo.list.map(c => [c.name, c.g, c.s, c.n, c.r, effPoor(c.g, c.r)]), '薬ごとの効き目（別計算） #' + it);
    const wo = weekendOracle(b.days, TODAY), mgo = morningOracle(b.days, TODAY);
    eq([an.weekend.wr, an.weekend.wh, an.weekend.dr, an.weekend.dh, an.morning.onset, an.morning.am, an.severeRun], [wo.wr, wo.wh, wo.dr, wo.dh, mgo.onset, mgo.am, severeOracle(b.days, TODAY)], '土日・午前・強い日の数字（別計算） #' + it);
    if (opts.showMenstruation) { const me = mensOracle(b.days, TODAY); eq([an.mens.cycles, an.mens.hits, Array.from(an.mens.starts)], [me.cycles, me.hits, me.starts], '生理の数字（別計算） #' + it); ok(Math.abs(an.mens.p - me.p) < 1e-9, '生理の偏りの確率（別計算） #' + it); }
    else ok(an.mens === null, '生理の欄がオフのときは、生理の分析をしない');
    /* 組み合わせの決まり */
    ok(mohCards(an).length <= 1, '薬の日数のカードが2つ以上出ています');
    eq(mohCards(an), mohCardOracle(an.moh.level, an.summary.headache), '薬の日数の段階とカードの対応');
    ok(!(hasCard(an, 'moh_criteria') && hasCard(an, 'freq_chronic')), '「基準に当てはまる可能性」と「月の半分以上」が同時に出ています');
    eq(hasCard(an, 'freq_chronic') || hasCard(an, 'moh_criteria'), an.summary.headache >= CHRONIC, '頭痛が月の半分以上のときの案内');
    ok(!(hasCard(an, 'freq_chronic') && hasCard(an, 'freq_prevent')), '「月の半分以上」と「予防の相談」が同時に出ています');
    ok(!(hasCard(an, 'trend_up') && hasCard(an, 'trend_down')), '「増えた」と「減った」が同時に出ています');
    ok(!(hasCard(an, 'untreated') && (an.moh.level !== 'ok' || an.summary.headache >= CHRONIC)), '薬の日数に注意が出ている、または頭痛が月の半分以上なのに「薬の記録がないつらい日」が出ています');
    ok(!(hasCard(an, 'no_headache') && (an.summary.headache > 0 || an.summary.medDays > 0 || hasCard(an, 'aura_note'))), '頭痛・頭痛薬・前兆の記録があるのに「頭痛なし」が出ています');
    ok(!(hasCard(an, 'effect_poor') && (hasCard(an, 'effect_good') || hasCard(an, 'late_intake'))), '「効きにくい」と「よく効く」「遅め」が同時に出ています');
    ok(!((hasCard(an, 'late_intake') || hasCard(an, 'untreated')) && an.cards.some(c => /^moh_/.test(c.id) || c.id === 'freq_chronic')), '「早めに飲む」「薬の記録がないつらい日」のカードが、薬の日数の注意や「月の半分以上」と同時に出ています');
    if (hasCard(an, 'effect_good')) eq(Array.from(cardOf(an, 'effect_good').tips).indexOf(A.cards.effect_good.tipsOveruse[0]) >= 0, an.moh.level !== 'ok', '「よく効いている」のカードの、飲む日が多いときの文');
    if (hasCard(an, 'trend_down') && an.cards.some(c => c.level === 'alert' || c.level === 'caution')) eq(Array.from(cardOf(an, 'trend_down').tips), A.cards.trend_down.tipsCaution, '「注意」と一緒に出る「減った」の文');
    /* トリプタンを飲んだ日を1日足しても、注意の段階は下がらない */
    const before = RANK[an.moh.level];
    let free = null; for (let k = 0; k < P; k++) { const d = b.days[addDays(TODAY, -k)]; if (!d || !d.meds.some(m => clsNames(m.name).indexOf('triptan') >= 0)) { free = k; break; } }
    if (free != null) {
      const key = addDays(TODAY, -free), old = b.days[key];
      b.days[key] = old ? Object.assign({}, old, { meds: old.meds.concat([{ name: 'トリプタン', time: '12:00', effect: null }]) }) : { pain: { am: 0, pm: 1, night: 0 }, impact: 0, meds: [{ name: 'トリプタン', time: '12:00', effect: null }], menstruation: false, painType: null, symptoms: [], triggers: [], memo: '' };
      ok(RANK[run(b).moh.level] >= before, 'トリプタンの日を足したら注意の段階が下がりました #' + it);
    }
  }
  /* でたらめな記録が、いろいろな場合に当たっていること（件数を減らして実行したときは確認しない） */
  if (FUZZ_N >= 3000) {
    Object.keys(SPEC).concat(['trigger']).forEach(id => ok(!!seenCards[id], 'でたらめな記録に、一度も出てこないカードがあります: ' + id));
    ['ok', 'approach', 'over', 'sustained'].forEach(lv => ok(!!seenLevels[lv], 'でたらめな記録に、一度も出てこない薬の日数の段階があります: ' + lv));
    ok(withPrev >= FUZZ_N * 0.2 && withPrev <= FUZZ_N * 0.95, '「前の期間」があるもの・ないものの両方が十分にあること（' + withPrev + '件）');
    ok(multiNames >= FUZZ_N * 0.3, '1つの名前に2つの薬を書いた記録が十分にあること（' + multiNames + '件）');
  }
});

/* ============ 18. 確認用の全カード ============ */
group('確認用の表示（すべてのカード）', () => {
  const all = H.allCards(), got = all.map(c => c.id);
  Object.keys(A.cards).filter(id => id !== 'trigger').forEach(id => ok(got.indexOf(id) >= 0, '確認用の表示に出ていないカードがあります: ' + id));
  O.triggers.forEach(t => ok(got.indexOf('trigger_' + t.id) >= 0, '確認用の表示に出ていないきっかけがあります: ' + t.id));
  all.forEach(c => [c.title].concat(Array.from(c.facts), Array.from(c.tips)).forEach(s => ok(typeof s === 'string' && s.length > 0 && !/[{}]|undefined|NaN|null/.test(s), '確認用の文が不正です: ' + c.id + ' / ' + s)));
  all.forEach(c => checkMeta(c, '確認用の表示'));
  eq(got.length, new Set(got).size, '確認用の表示に同じカードが2回出ていない');
  /* 並び順は、ふつうの表示と同じ（まず確認したいこと → よい点 → あなたの記録から） */
  { const order = ['priority', 'good', 'pattern'], g = all.map(c => order.indexOf(c.group)); ok(g.every((v, i) => i === 0 || v >= g[i - 1]), '確認用の表示の並び順'); }
  /* 「できること」は、設定の文面がすべて入っている。足す文（吐き気止め・トリプタン）もふくむ */
  all.forEach(c => {
    const t = A.cards[c.id.indexOf('trigger_') === 0 ? 'trigger' : c.id], tips = Array.from(c.tips);
    const alt = list => list.map(s => A.text.reviewAlt + s);                       // 場面によって入れ替わる文・足す文には、しるしが付く
    const base = c.id.indexOf('trigger_') === 0 ? A.triggerTips[c.id.slice(8)] : c.id === 'effect_poor' ? t.tips.slice(0, 1).concat(alt(t.tipNausea ? [t.tipNausea] : []), t.tips.slice(1), alt(t.tipOveruse ? [t.tipOveruse] : []))
      : (c.id === 'aura_note' || c.id === 'late_intake') ? t.tips.concat(alt(t.tipsTriptan)) : c.id === 'trend_down' ? t.tips.concat(alt(t.tipsCaution)) : c.id === 'effect_good' ? t.tips.concat(alt(t.tipsOveruse)) : t.tips;
    eq(tips, base.map(s => put(s, pv({ months: MONTHS }))), '確認用の表示の「できること」: ' + c.id);
    ok(c.title === put(t.title, pv({ name: (O.triggers.find(x => 'trigger_' + x.id === c.id) || {}).label, n: A.trigger.minCount })) || c.id.indexOf('trigger_') !== 0, '確認用の表示の見出し: ' + c.id);
  });
  /* 設定にある「できること」の文（tips、tip…、tips… のどの項目も）は、確認用の表示に必ず出ている。
     あとで「場面によって出す文」を足したときに、確認用の表示への入れ忘れに気づくための点検 */
  {
    const shownIn = id => { const o = {}; all.filter(c => c.id === id || (id === 'trigger' && c.id.indexOf('trigger_') === 0)).forEach(c => Array.from(c.tips).forEach(x => { o[x] = 1; })); return o; };
    let seen = 0;
    Object.keys(A.cards).forEach(id => Object.keys(A.cards[id]).filter(k => /^tip/.test(k)).forEach(k => [].concat(A.cards[id][k]).forEach(x => {
      if (typeof x !== 'string' || x === '') return;
      const v = put(x, pv({ months: MONTHS })), sh = shownIn(id); seen++;
      ok(!!(sh[v] || sh[A.text.reviewAlt + v]), '設定の文が、確認用の表示に出ていません: cards.' + id + '.' + k + ' / ' + x);
    })));
    ok(seen > 20, '確認用の表示とくらべる文が少なすぎます');
    O.triggers.filter(t => A.triggerTips[t.id]).forEach(t => { const sh = shownIn('trigger_' + t.id); A.triggerTips[t.id].forEach(x => ok(!!sh[x], 'きっかけの文が、確認用の表示に出ていません: ' + t.id + ' / ' + x)); });
  }
  /* 設定にある「記録から」の文（fact、fact… のどの項目も）も、確認用の表示に必ず出ている（文を目じるしに置き換えて確かめ、元に戻す） */
  {
    const saved = [], marks = [];
    const before = JSON.stringify(A);
    try {
      Object.keys(A.cards).forEach(id => Object.keys(A.cards[id]).filter(k => /^fact/.test(k) && typeof A.cards[id][k] === 'string' && A.cards[id][k] !== '').forEach(k => {
        const mark = '〔' + id + '.' + k + '〕'; saved.push([A.cards[id], k, A.cards[id][k]]); A.cards[id][k] = mark; marks.push([id, mark]);
      }));
      const shown = H.allCards();
      marks.forEach(m => ok(shown.some(c => (c.id === m[0] || (m[0] === 'trigger' && c.id.indexOf('trigger_') === 0)) && Array.from(c.facts).indexOf(m[1]) >= 0), '設定の「記録から」の文が、確認用の表示に出ていません: ' + m[1]));
      ok(marks.length > 20, '確認用の表示とくらべる「記録から」の文が少なすぎます');
    } finally { saved.forEach(x => { x[0][x[1]] = x[2]; }); }
    eq(JSON.stringify(A), before, '確かめるために置き換えた文を、元に戻している');
  }
  /* 例の数字は、設定の基準から作る（基準に当たる数字になっている） */
  const num = (c, re) => { const m = Array.from(c.facts).join(' ').match(re); return m ? Number(m[1]) : null; };
  const byId = id => all.find(c => c.id === id);
  ok(num(byId('few_records'), /記録があるのは(\d+)日/) < A.minRecordedDays || !/記録があるのは/.test(A.cards.few_records.fact), '確認用：記録が少ない例の日数');
  ok(byId('freq_chronic').facts.join('').indexOf(String(A.frequency.chronicDays + 1)) >= 0, '確認用：月の半分以上の例の日数');
  ok(byId('severe_long').facts.join('').indexOf(String(Math.max(1, A.severe.minRunDays))) >= 0, '確認用：強い頭痛が続いた例の日数');
  ok(byId('moh_over').facts.join('').indexOf(put(A.text.mohItem, { label: clsOf('triptan').label, days: clsOf('triptan').limitDays + 1, limit: clsOf('triptan').limitDays, max: clsOf('triptan').limitDays - 1 })) >= 0, '確認用：目安以上の例の行');
  ok(byId('moh_sustained').facts.join('').indexOf(put(A.text.mohSustained, { months: MONTHS })) >= 0, '確認用：続いている例の行');
});

/* ============ 18b. 確認用の表示：例の数字 ============ */
group('確認用の表示：例の数字が、設定の基準と合っていること', () => {
  /* 文面を一時的に「名前=値」の形に置き換えて、例に使われた数字を取り出す（終わったら元に戻す） */
  const KEYS = ['n', 'prev', 'hd', 'months', 'days', 'hours', 'cycles', 'hits', 'before', 'until', 'wr', 'wh', 'dr', 'dh', 'name', 'label', 'limit', 'max', 'rated', 'good', 'period'];
  const tpl = tag => tag + ';' + KEYS.map(k => k + '={' + k + '}').join(';');
  const parse = s => { const o = {}; s.split(';').forEach((kv, i) => { if (i === 0) { o.tag = kv; return; } const at = kv.indexOf('='), v = kv.slice(at + 1); o[kv.slice(0, at)] = v === '' ? null : (/^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v); }); return o; };
  const examples = () => {
    const saved = [], setv = (obj, key, val) => { saved.push([obj, key, Object.prototype.hasOwnProperty.call(obj, key), obj[key]]); obj[key] = val; };
    try {
      Object.keys(A.cards).forEach(id => setv(A.cards[id], 'fact', tpl('fact')));
      setv(A.text, 'mohItem', tpl('item')); setv(A.text, 'mohSustained', tpl('sus')); setv(A.text, 'effItem', tpl('eff'));
      setv(A.cards.freq_prevent, 'factHeadache', tpl('fpH')); setv(A.cards.freq_prevent, 'factImpact', tpl('fpI')); setv(A.cards.freq_prevent, 'factMeds', tpl('fpM'));
      setv(A.cards.effect_poor, 'factLate', tpl('late'));
      const out = {};
      H.allCards().forEach(c => { out[c.id] = {}; Array.from(c.facts).map(parse).forEach(x => { out[c.id][x.tag] = x; }); });
      return out;
    } finally { saved.reverse().forEach(([obj, key, had, val]) => { if (had) obj[key] = val; else delete obj[key]; }); }
  };
  const before = JSON.stringify(A), ex = examples();
  eq(JSON.stringify(A), before, '確認のために書き換えた文面を、元に戻している');
  const tri = clsOf('triptan'), sim = clsOf('simple'), E = A.effect, W = A.weekend, MO = A.morning, M = A.mens, F = A.frequency, U = A.untreated;
  const f = (id, tag) => (ex[id] || {})[tag || 'fact'] || {};
  const between = (v, lo, hi) => typeof v === 'number' && v >= lo && v <= hi;
  /* どの例も、期間の日数は設定のとおり */
  Object.keys(ex).forEach(id => ['fact', 'fpH', 'fpI', 'fpM', 'late'].forEach(tag => { if (ex[id][tag]) eq(ex[id][tag].period, P, '例の期間の日数: ' + id + ' ' + tag); }));
  ok(between(f('few_records').n, 1, Math.max(1, A.minRecordedDays - 1)), '例：記録が少ない（基準より少ない日数）');
  ok(between(f('pain_missing').n, Math.max(1, A.painMissing.minDays), P), '例：痛みの強さが入っていない日（基準以上の日数）');
  /* 薬の日数の例：トリプタンで、目安以上の行と、目安に近い行 */
  ['moh_criteria', 'moh_sustained', 'moh_over'].forEach(id => {
    const x = f(id, 'item');
    eq([x.label, x.limit, x.max], [tri.label, tri.limitDays, tri.limitDays - 1], '例：薬の行の名前と目安の数字 ' + id);
    ok(between(x.days, tri.limitDays, P), '例：目安以上の日数 ' + id);
  });
  eq([f('moh_criteria', 'sus').months, f('moh_sustained', 'sus').months, f('moh_criteria').months, f('moh_sustained').months], [MONTHS, MONTHS, MONTHS, MONTHS], '例：続いている月の数');
  ok(!ex.moh_over.sus && !ex.moh_approach.sus, '例：続いていないカードには「続いています」の行を入れない');
  ok(between(f('moh_criteria').hd, CHRONIC, P), '例：頭痛が月の半分以上（基準以上の日数）');
  { const x = f('moh_approach', 'item'); eq([x.label, x.limit, x.max, x.days], [tri.label, tri.limitDays, tri.limitDays - 1, tri.cautionDays > 0 ? tri.cautionDays : tri.limitDays - 1], '例：目安に近い行'); }
  ok(between(f('freq_chronic').n, CHRONIC, P), '例：月の半分以上');
  ok(between(f('severe_long').n, Math.max(1, A.severe.minRunDays), P), '例：強い頭痛が続いた日数');
  ok(between(f('freq_prevent', 'fpH').n, F.frequentDays, CHRONIC - 1), '例：予防の相談（頭痛の日数は、基準以上で月の半分より少ない）');
  ok(between(f('freq_prevent', 'fpI').n, F.impactDays, P), '例：予防の相談（支障のあった日数）');
  ok(between(f('freq_prevent', 'fpM').n, A.moh.manyDays, P), '例：予防の相談（頭痛薬を飲んだ日数）');
  ok(between(f('untreated').n, Math.max(1, U.minDays), P), '例：薬の記録がないつらい日');
  { const x = f('effect_poor', 'eff'), l = f('effect_poor', 'late');
    eq(x.name, sim.keywords[0], '例：効きにくい薬の名前');
    ok(x.rated >= E.minRated && effPoor(x.good, x.rated) && !effPoor(x.good + 1, x.rated), '例：効きにくい薬（「よく効いた」があと1回多ければ当てはまらない、ぎりぎりの数字）');
    eq([f('effect_poor').days, l.hours], [E.lookbackDays, A.late.gapHours], '例：効き目を見る期間と、遅めの時間');
    ok(between(l.n, Math.max(1, A.late.minDays), P), '例：遅めの日数（効き目のカード）'); }
  { const x = f('late_intake'); eq(x.hours, A.late.gapHours, '例：遅めの時間（ヒント）'); ok(between(x.n, Math.max(1, A.late.minDays), P), '例：遅めの日数（ヒント）'); }
  { const x = f('trend_up'); ok(x.prev >= 0 && x.n - x.prev >= A.trend.up && x.n <= P, '例：増えている（差が基準以上）'); }
  { const x = f('trend_down'); ok(x.n >= 0 && x.prev - x.n >= A.trend.down && x.prev <= P, '例：減っている（差が基準以上）'); }
  ok(between(f('aura_note').n, 1, P), '例：前兆の日数');
  { const x = f('effect_good', 'eff'); eq(x.name, tri.keywords[0], '例：よく効いている薬の名前'); ok(x.rated >= E.minRated && x.good <= x.rated && !effPoor(x.good, x.rated), '例：よく効いている薬'); eq(f('effect_good').days, E.lookbackDays, '例：効き目を見る期間（よい点）'); }
  ok(between(f('no_headache').n, A.minRecordedDays, P), '例：頭痛なし（記録した日数は基準以上で、期間の日数まで）');
  O.triggers.forEach(t => { if (A.triggerTips[t.id]) { const x = f('trigger_' + t.id); eq(x.name, t.label, '例：きっかけの名前 ' + t.id); ok(between(x.n, A.trigger.minCount, P), '例：きっかけの日数 ' + t.id); } });
  { const x = f('mens'); ok(x.cycles >= M.minCycles && x.hits >= M.minHits && x.hits <= x.cycles, '例：生理の回数'); eq([x.before, x.until], [M.daysBefore, M.daysAfterStart + 1], '例：生理の前後の日数'); }
  { const x = f('weekend');
    eq([x.days, x.wr + x.dr], [W.lookbackDays, W.lookbackDays], '例：土日と平日の日数の合計');
    ok(Math.abs(x.wr - W.lookbackDays * 2 / 7) <= 0.5, '例：土日の日数は、期間の7分の2');
    ok(x.wr >= W.minWeekendRecorded && x.dr >= W.minWeekdayRecorded && between(x.wh, W.minWeekendHeadache, x.wr) && between(x.dh, 0, x.dr), '例：土日と平日の日数');
    if (W.alpha > 0) ok(x.wh * x.dr >= W.ratio * x.dh * x.wr && tailOracle(x.wh, x.wh + x.dh, x.wr / (x.wr + x.dr)) <= W.alpha, '例：土日に多い（カードが出る決まりに合う数字）  ' + JSON.stringify(x)); }
  { const x = f('morning'); eq(x.days, MO.lookbackDays, '例：朝の頭痛を見る期間'); if (MO.minDays > 0 && MO.alpha > 0) ok(x.n >= MO.minDays && x.n <= x.hd && x.n >= MO.ratio * x.hd && tailOracle(x.n, x.hd, MO.baseRate) <= MO.alpha, '例：朝から始まる頭痛（カードが出る決まりに合う数字）  ' + JSON.stringify(x));
    if (MO.minDays === 5 && MO.ratio === 0.7 && MO.baseRate === 0.5 && MO.alpha === 0.05) eq([x.hd, x.n], [8, 7], '例：朝から始まる頭痛の数字（初期値のとき）'); }
  ['attack_migraine_like', 'attack_tension_like'].forEach(id => ok(between(f(id).n, A.attack.minDays, P), '例：過ごし方のカードの日数 ' + id));
  /* 「目安に近い」の日数を使わない設定（0）のときは、目安の1日前の数字を例に使う */
  withConfig(tri, { cautionDays: 0 }, () => eq(examples().moh_approach.item.days, tri.limitDays - 1, '例：目安に近い行（cautionDays が0のとき）'));
  /* 朝から始まる頭痛の例：基準を変えても、カードが出る決まりに合う、いちばん小さい組み合わせ「{hd}日のうち{n}日」になる（初期値のときだけ確認） */
  if (MO.minDays === 5 && MO.ratio === 0.7 && MO.baseRate === 0.5 && MO.alpha === 0.05 && MO.lookbackDays === 60) {
    const moEx = patch => { let r = null; withConfig(MO, patch, () => { const x = examples().morning.fact; r = [x.hd, x.n]; }); return r; };
    eq(moEx({ ratio: 0.875 }), [8, 7], '例：朝（割合の基準とちょうど同じ組み合わせは使う）');
    eq(moEx({ ratio: 0.9 }), [10, 9], '例：朝（割合の基準を上げたとき）');
    eq(moEx({ ratio: 1 }), [5, 5], '例：朝（すべて午前でないと出ない基準のとき）');
    eq(moEx({ alpha: 1, ratio: 0.5 }), [6, 5], '例：朝（偶然の確認を外したとき。日数の基準より少ない例は使わない）');
    eq(moEx({ alpha: H.binomTail(7, 8, 0.5) }), [8, 7], '例：朝（偏りの確率が基準とちょうど同じ組み合わせは使う）');
    eq(moEx({ lookbackDays: 8 }), [8, 7], '例：朝（見る期間の日数とちょうど同じ日数の例は使う）');
    eq(moEx({ lookbackDays: 7 }), [5, 5], '例：朝（見る期間に入る組み合わせがないとき）');
    eq(moEx({ minDays: 9 }), [10, 9], '例：朝（日数の基準を上げたとき）');
    eq(moEx({ minDays: 1, alpha: 1, ratio: 0.5 }), [2, 1], '例：朝（日数の基準が1日のとき）');
    eq(moEx({ minDays: 1, alpha: 1, ratio: 1 }), [1, 1], '例：朝（1日だけでも出る基準のとき）');
    eq(moEx({ minDays: 1, ratio: 1 }), [5, 5], '例：朝（すべて午前の例は、偶然とは考えにくい日数から）');
    eq(moEx({ alpha: 1e-30 }), [5, 5], '例：朝（決まりに合う組み合わせがないときは、日数の基準ちょうど）');
    eq(moEx({ minDays: 1, alpha: 1e-30 }), [1, 1], '例：朝（決まりに合う組み合わせがなく、日数の基準が1日のとき）');
  }
});

/* ============ 19. 形のくずれた記録 ============ */
group('形のくずれた記録でも、こわれない', () => {
  const t = TODAY, k = n => addDays(t, -n);
  const cases = {
    '記録なし（空）': {}, '記録なし（null）': null, '記録なし（undefined）': undefined,
    '中身のない日': { [k(0)]: {}, [k(1)]: {}, [k(2)]: {} },
    'null の日': { [k(0)]: null, [k(1)]: undefined, [k(2)]: { pain: { am: 1, pm: 0, night: 0 } } },
    '痛みの欄がない日': { [k(0)]: { meds: [{ name: 'トリプタン', time: '09:00', effect: 'good' }] }, [k(1)]: { pain: null, meds: [{ name: 'ロキソニン' }] } },
    '薬の欄の形がちがう日': { [k(0)]: { pain: { am: 2 }, meds: [{}, { name: null }, { name: 123, time: 900, effect: 1 }, { name: undefined, time: null }] } },
    '症状・きっかけの欄がない日': { [k(0)]: { pain: { am: 3, pm: 3, night: 3 }, impact: 2 }, [k(1)]: { pain: { am: 3, pm: 3, night: 3 }, symptoms: null, triggers: null, painType: 'throb' } },
    '知らないきっかけ・症状': { [k(0)]: { pain: { am: 1 }, triggers: ['constructor', '__proto__', 'toString', 'sleepless'], symptoms: ['__proto__', 'aura'] }, [k(1)]: { pain: { am: 1 }, triggers: ['constructor'] }, [k(2)]: { pain: { am: 1 }, triggers: ['constructor'] } },
    '日付でない目印': { 'abc': { pain: { am: 3 }, menstruation: true }, '': { pain: { am: 3 }, menstruation: true }, '2026-13-45': { pain: { am: 3 }, menstruation: true }, '0000-00-00': { menstruation: true }, [k(0)]: { pain: { am: 1, pm: 0, night: 0 } } },
    '先の日付': { [addDays(t, 5)]: { pain: { am: 3, pm: 3, night: 3 }, menstruation: true, meds: [{ name: 'トリプタン' }] }, [k(0)]: { pain: { am: 0, pm: 0, night: 0 } } },
    '文字で入った数字': { [k(0)]: { pain: { am: '2', pm: '0', night: '' }, impact: '1', meds: [] } },
  };
  Object.keys(cases).forEach(label => {
    let an = null, err = null;
    try { an = H.analyze(cases[label], t, {}); } catch (e) { err = e; }
    ok(!err, label + '：例外が出ました: ' + (err && err.message));
    if (!an) return;
    ok(Array.isArray(Array.from(an.cards)) && an.summary && typeof an.summary.recorded === 'number', label + '：結果の形');
    an.cards.forEach(c => { checkMeta(c, label); [c.title].concat(Array.from(c.facts), Array.from(c.tips)).forEach(s => ok(typeof s === 'string' && s.length > 0 && !/[{}]|undefined|NaN/.test(s), label + '：カードの文が不正です: ' + c.id + ' / ' + s)); });
  });
  /* 先の日付の記録は、数えない */
  { const an = H.analyze(cases['先の日付'], t, {}); eq([an.summary.recorded, an.summary.headache, an.summary.medDays, Array.from(an.mens.starts)], [1, 0, 0, []], '先の日付の記録は数えない'); }
  /* 知らないきっかけは、カードにしない */
  { const an = H.analyze(cases['知らないきっかけ・症状'], t, {}); ok(ids(an).filter(x => x.indexOf('trigger_') === 0).length === 0, '知らないきっかけは、カードにしない'); }
  /* 今日の日付を変えても、期間の区切りは「今日をふくむ periodDays 日」 */
  ['2026-12-03', '2027-01-01', '2028-02-29', '2028-03-01', '2026-03-09', '2026-11-02'].forEach(day => {
    const b = builder(day); b.set(0, { p: [0, 1, 0] }).set(P - 1, { p: [0, 1, 0] }).set(P, { p: [0, 1, 0] }).set(2 * P - 1, { p: [0, 1, 0] }).set(2 * P, { p: [0, 1, 0] });
    const an = run(b, {}, day);
    eq([an.summary.from, an.summary.to, an.windows.map(w => w.headache).slice(0, 3), an.windows.map(w => [w.from, w.to]).slice(0, 3)],
      [addDays(day, -(P - 1)), day, [2, 2, 1], [0, 1, 2].map(w => [addDays(day, -((w + 1) * P - 1)), addDays(day, -(w * P))])], '期間の区切り（今日＝' + day + '）');
  });
});

/* ============ 設定の境目（基準を1にしたとき・続けてみる期間を少なくしたとき）と、痛みの欄がない日 ============ */
group('設定の境目（基準が1のとき・続けてみる期間が3より少ないとき）と、痛みの欄がない日', () => {
  /* 続けてみる期間の数を1や2にしても、「3つの期間のどこかにトリプタンの記録」は、3つめの期間まで見る */
  [1, 2, 3].forEach(n => withConfig(A.moh, { sustainedWindows: n }, () => {
    const AU = A.cards.aura_note, b = builder(TODAY);
    b.set(0, { p: [0, 1, 0], sym: ['aura'] }); b.set(2 * P + 3, { p: [0, 2, 0], m: [['トリプタン', '10:00', null]] });
    const an = run(b), c = cardOf(an, 'aura_note');
    ok(an.windows.length >= 3, '続けてみる期間が' + n + 'でも、期間は3つ以上数える');
    eq(c ? Array.from(c.tips) : null, AU.tips.concat(AU.tipsTriptan), '続けてみる期間が' + n + 'でも、3つめの期間のトリプタンの記録を見る');
    const b2 = builder(TODAY); b2.set(0, { p: [0, 1, 0], sym: ['aura'] }); b2.set(3 * P + 3, { p: [0, 2, 0], m: [['トリプタン', '10:00', null]] });
    const c2 = cardOf(run(b2), 'aura_note');
    eq(c2 ? Array.from(c2.tips) : null, n > 3 ? AU.tips.concat(AU.tipsTriptan) : AU.tips, '続けてみる期間が' + n + 'のとき、4つめの期間の記録は見ない');
    /* 吐き気の記録も、同じく3つめの期間まで見る（効きにくい薬のカードの、吐き気止めの文） */
    { const EP = A.cards.effect_poor, mk3 = off => { const b3 = builder(TODAY); for (let j = 0; j <= A.effect.minRated; j++) b3.set(j, { p: [0, 2, 0], m: [['トリプタン', '13:00', 'none']] }); b3.set(off, { p: [0, 2, 0], sym: ['nausea'] }); const c3 = cardOf(run(b3), 'effect_poor'); return c3 ? Array.from(c3.tips).indexOf(EP.tipNausea) >= 0 : null; };
      eq([mk3(2 * P + 3), mk3(3 * P + 3)], [true, false], '続けてみる期間が' + n + 'でも、吐き気の記録は3つめの期間まで見る（4つめは見ない）'); }
  }));
  /* 支障のあった日の基準を1にすると、1日で予防の相談を出す（0日では出さない） */
  withConfig(A.frequency, { impactDays: 1 }, () => {
    const mk = n => { const b = builder(TODAY); for (let j = 0; j < n; j++) b.set(j * 3, { p: [0, 1, 0], i: 1 }); b.fill(0, P - 1); return run(b); };
    eq([hasCard(mk(0), 'freq_prevent'), hasCard(mk(1), 'freq_prevent'), hasCard(mk(2), 'freq_prevent')], [false, true, true], '支障のあった日の基準が1のとき');
    { const b = builder(TODAY); b.set(0, { p: [0, 1, 0], i: 1 }); b.fill(0, P - 1); eq(view(run(b)), cardsOracle(b.days, TODAY, {}), '支障のあった日の基準が1のとき（別の計算と同じ）'); }
  });
  /* 痛み方のカードの基準を1にすると、1日で出す（0日では出さない） */
  withConfig(A.attack, { minDays: 1 }, () => {
    const mk = (type, pain, n) => { const b = builder(TODAY); for (let j = 0; j < n; j++) b.set(j * 3, { p: [0, pain, 0], type }); b.fill(0, P - 1); return run(b); };
    eq([hasCard(mk('throb', A.attack.throbMinPain, 0), 'attack_migraine_like'), hasCard(mk('throb', A.attack.throbMinPain, 1), 'attack_migraine_like')], [false, true], '片頭痛らしい日の基準が1のとき');
    eq([hasCard(mk('tight', 1, 0), 'attack_tension_like'), hasCard(mk('tight', 1, 1), 'attack_tension_like')], [false, true], '緊張型らしい日の基準が1のとき');
  });
  /* 頭痛薬・頭痛薬でない薬・辞書にない名前を、1つの名前にまとめて書いたとき：頭痛薬が1つでも見つかれば、「種類がわからない薬」は足さない */
  [['ロキソニン、ナウゼリン、なぞの薬', ['simple', 'antiemetic']], ['ナウゼリン、なぞの薬、ロキソニン', ['antiemetic', 'simple']], ['ミグシス、なぞの薬、トリプタン', ['prevent', 'triptan']],
    ['ナウゼリン、なぞの薬', ['antiemetic', 'other']], ['なぞの薬、ロキソニン', ['simple']]].forEach(x => eq(Array.from(H.classifyAll(x[0])), x[1], '「' + x[0] + '」の種類分け'));
  /* 痛みの欄そのものがない日（読み込んだ記録など）：痛みを入れていない日として数える（「痛みなし」とはみなさない） */
  {
    const k = n => addDays(TODAY, -n);
    const days = { [k(0)]: { meds: [{ name: 'トリプタン', time: '09:00', effect: 'good' }] }, [k(1)]: { pain: null, meds: [{ name: 'ロキソニン' }] } };
    const an = H.analyze(days, TODAY, {});
    eq([an.windows[0].medNoPain, an.summary.recorded, an.summary.headache, an.summary.medDays], [2, 2, 0, 2], '痛みの欄がない日の数え方');
    eq(hasCard(an, 'pain_missing'), A.painMissing.minDays > 0 && 2 >= A.painMissing.minDays, '痛みの欄がない日は、痛みの入っていない日として知らせる');
    ok(!hasCard(an, 'no_headache'), '痛みの欄がない日は、「頭痛なし」に数えない');
    /* 痛みの欄がない日だけの記録（薬なし）：何日あっても、「頭痛のない日」には数えない */
    const d2 = {}; for (let j = 0; j < P; j++) d2[k(j)] = { meds: [] };
    const a2 = H.analyze(d2, TODAY, {});
    eq([a2.windows[0].recorded, a2.windows[0].painEntered, a2.summary.headache, hasCard(a2, 'no_headache')], [P, 0, 0, false], '痛みの欄がない日だけ（薬なし）：「頭痛なし」は出さない');
    /* 前の日に痛みの欄がないとき：止まらず、新しく始まった頭痛として数える */
    let a3 = null, msg = ''; try { a3 = H.analyze({ [k(1)]: { meds: [] }, [k(0)]: { pain: { am: 1, pm: 0, night: 0 }, meds: [] } }, TODAY, {}); } catch (e) { msg = String(e && e.message); }
    eq([msg, a3 && a3.morning.onset, a3 && a3.morning.am], ['', 1, 1], '前の日に痛みの欄がないとき：止まらず、午前から始まった日に数える');
  }
});

/* ============ 長く使いつづけたとき ============ */
group('計算を何度もくり返しても、結果が変わらない（日付と薬の名前の覚え書きがいっぱいになったあとも）', () => {
  const e = EX.find('moh-tsuzuku'), days = e.build(TODAY).days;
  const first = JSON.stringify(view(H.analyze(days, TODAY, { showMenstruation: true })));
  /* 日付を1日ずつ変えて、400日分の計算をする（日付の覚え書きの上限をこえる量）。毎回、別計算と合うことも見る */
  let bad = 0, crashed = '';
  try {
    for (let i = 0; i < 400; i++) {
      const t = addDays('2024-01-01', i), ex = EX.list[i % EX.list.length], dd = ex.build(t).days;
      const an = H.analyze(dd, t, { showMenstruation: true });
      if (i % 8 === 0 && JSON.stringify(view(an)) !== JSON.stringify(cardsOracle(dd, t, { showMenstruation: true }))) bad++;
    }
  } catch (err) { crashed = String(err && err.message); }
  eq(crashed, '', '計算を400日分くり返しても、止まらない');
  eq(bad, 0, '計算を400日分くり返しても、別計算と合う');
  /* 薬の名前を700種類、種類分けする（名前の覚え書きの上限をこえる量）。そのあとも、種類分けは同じ */
  const before = ['イミグラン', 'イブ', 'ロキソニン', 'なぞの薬', 'プリンペラン ロキソニン'].map(n => H.classifyAll(n));
  for (let i = 0; i < 700; i++) eq(H.classifyAll('なぞの薬その' + i), [A.unknownClass.id], 'はじめて見る名前の種類分け ' + i);
  eq(['イミグラン', 'イブ', 'ロキソニン', 'なぞの薬', 'プリンペラン ロキソニン'].map(n => H.classifyAll(n)), before, '名前を700種類調べたあとも、種類分けは同じ');
  eq(H.classifyAll('レイボーその701'), [clsOf('ditan').id], '覚え書きがいっぱいのあとに見た名前も、正しく分ける');
  eq(JSON.stringify(view(H.analyze(days, TODAY, { showMenstruation: true }))), first, 'くり返したあとも、はじめと同じ結果');
});

/* ============ 設定がくずれているとき ============ */
group('設定がくずれていても、固まらない・変な文字を出さない', () => {
  /* 期間の長さが数字でないとき：計算が終わらなくならず、理由を出して止まる */
  ['30日', undefined, null, 0, 2.5, NaN, -30].forEach(bad => withConfig(A, { periodDays: bad }, () => {
    let m1 = '', m2 = '';
    try { H.analyze({}, TODAY, {}); } catch (e) { m1 = String(e && e.message); }
    try { H.allCards(); } catch (e) { m2 = String(e && e.message); }
    ok(/periodDays/.test(m1), 'periodDays が「' + String(bad) + '」のとき、理由を出して止まる');
    ok(/periodDays/.test(m2), 'periodDays が「' + String(bad) + '」のとき、確認用の表示も理由を出して止まる');
  }));
  /* 期間の長さが1以上の整数なら、止まらずに、その長さで期間を区切る（1日でもよい） */
  [1, 7, 45].forEach(len => withConfig(A, { periodDays: len }, () => {
    const b = builder(TODAY); b.set(0, { p: [0, 2, 0] }); b.set(len, { p: [0, 1, 0] }); b.set(len * 2, { p: [0, 0, 3] });
    let an = null, all = null, msg = '';
    try { an = H.analyze(b.days, TODAY, {}); all = H.allCards(); } catch (e) { msg = String(e && e.message); }
    ok(!!an && !!all, 'periodDays が ' + len + ' のとき、止まらない ' + msg);
    if (!an) return;
    eq(an.period, len, 'periodDays が ' + len + ' のときの、期間の長さ');
    eq([an.summary.from, an.summary.to], [addDays(TODAY, -(len - 1)), TODAY], 'periodDays が ' + len + ' のときの、直近の期間');
    eq(an.windows.slice(0, 3).map(w => [w.from, w.to, w.headache]), [0, 1, 2].map(i => [addDays(TODAY, -(len * (i + 1) - 1)), addDays(TODAY, -(len * i)), 1]), 'periodDays が ' + len + ' のときの、3つの期間と頭痛の日数');
  }));
  /* 「約◯か月」の数字は、期間の長さ × 続けてみる期間の数 ÷ 30 を、四捨五入したもの（設定を一時的に書き換えて確かめる）。
     45日は約2か月（1.5）、44日は約1か月（1.47）、84日は約3か月（2.8）、120日は約4か月 */
  [[15, 3, 2], [22, 2, 1], [28, 3, 3], [30, 4, 4]].forEach(row => withConfig(A, { periodDays: row[0] }, () => withConfig(A.moh, { sustainedWindows: row[1] }, () => {
    const tri = clsOf('triptan'), b = builder(TODAY);
    for (let w = 0; w < row[1]; w++) for (let d = 0; d < tri.limitDays; d++) b.set(w * row[0] + d, { p: [0, 2, 0], m: [[sampleName(tri), '', null]] });
    const line = put(A.text.mohSustained, { months: row[2] });
    let an = null, all = null, msg = '';
    try { an = H.analyze(b.days, TODAY, {}); all = H.allCards(); } catch (e) { msg = String(e && e.message); }
    ok(!!an && !!all, '期間' + row[0] + '日 × ' + row[1] + 'つで、止まらない ' + msg);
    if (!an || !all) return;
    const card = an.cards.find(c => c.id === 'moh_sustained' || c.id === 'moh_criteria');
    ok(!!card && Array.from(card.facts).indexOf(line) >= 0, '期間' + row[0] + '日 × ' + row[1] + 'つのとき「約' + row[2] + 'か月」と出る ' + (card ? JSON.stringify(Array.from(card.facts)) : 'カードなし'));
    ['moh_sustained', 'moh_criteria'].forEach(id => { const c = all.find(x => x.id === id); ok(!!c && Array.from(c.facts).indexOf(line) >= 0, '確認用の表示（' + id + '）も「約' + row[2] + 'か月」と出る（期間' + row[0] + '日 × ' + row[1] + 'つ）'); });
  })));
  /* 薬の種類を設定から消しても、確認用の表示（すべてのカード）がこわれない */
  [['triptan'], ['simple'], ['triptan', 'simple'], ['gepant', 'combo']].forEach(drop => withConfig(A, { medClasses: A.medClasses.filter(c => drop.indexOf(c.id) < 0) }, () => {
    let all = null, msg = '';
    try { all = H.allCards(); } catch (e) { msg = String(e && e.message); }
    ok(all && all.length > 10, '種類「' + drop.join('・') + '」を消しても、確認用の表示を作れる ' + msg);
    if (all) ok(all.every(c => Array.from(c.facts).concat(Array.from(c.tips), [c.title]).every(t => typeof t === 'string' && !/undefined|null|NaN/.test(t))), '種類「' + drop.join('・') + '」を消したとき、確認用の表示に変な文字が出ない');
  }));
  withConfig(clsOf('triptan'), { keywords: [] }, () => { let all = null; try { all = H.allCards(); } catch (e) {} ok(all && all.length > 10, '種類の keywords が空でも、確認用の表示を作れる'); });
  /* 文が抜けているとき：カードに「undefined」と出さない（その行を出さない） */
  const clean = an => view(an).every(c => c.facts.concat(c.tips, [c.title]).every(t => typeof t === 'string' && !/undefined/.test(t)));
  const bT = builder(TODAY); for (let d = 0; d < clsOf('triptan').limitDays; d++) bT.set(d, { p: [0, 2, 0], m: [['イミグラン', '13:00', null]] });
  ok(view(run(bT)).some(c => c.id === 'moh_over'), '（前提）トリプタンが目安以上の記録で、注意のカードが出る');
  withConfig(A.text, { mohItem: undefined }, () => ok(clean(run(bT)), 'text.mohItem が抜けていても、「undefined」と出さない'));
  const firstTip = A.cards.moh_over.tips[0];
  withConfig(A.cards.moh_over, { tips: ['', undefined, firstTip] }, () => {
    const c = view(run(bT)).find(x => x.id === 'moh_over');
    eq(c && c.tips, [firstTip], '空の文・抜けた文は、その行を出さない');
  });
  withConfig(A.cards.freq_prevent, { factImpact: undefined }, () => {
    const b = builder(TODAY); for (let d = 0; d < 5; d++) b.set(d, { p: [0, 1, 0], i: 2 });
    ok(clean(run(b.fill(0, P - 1))), 'freq_prevent.factImpact が抜けていても、「undefined」と出さない');
  });
});

/* ---- 結果 ---- */
const quiet = !!process.env.HD_CHILD;
if (!quiet) {
  console.log('アドバイスの表示ルールのテスト');
  groups.forEach(g => console.log('  ' + (g[2] ? '×' : '○') + ' ' + g[0] + '：' + g[1].toLocaleString() + '件' + (g[2] ? '（うち不一致 ' + g[2] + '件）' : '') + (process.env.HD_TIME ? '  [' + (g[3] / 1000).toFixed(1) + '秒]' : '')));
}
console.log((quiet ? '    ' : '') + '合計 ' + total.toLocaleString() + '件、不一致 ' + failed + '件');
if (failed) { console.log('\n不一致の内容（先頭' + fails.length + '件）:'); fails.forEach(f => console.log(' - ' + f)); process.exit(1); }

/* ---- 時刻の決まり（日本、夏時間のある地域）を変えて、もう一度 ---- */
if (!process.env.HD_CHILD && !process.env.HD_NO_TZ) {
  const cp = require('child_process');
  let bad = 0;
  ['Asia/Tokyo', 'America/New_York'].forEach(tz => {
    const r = cp.spawnSync(process.execPath, [__filename], { env: Object.assign({}, process.env, { TZ: tz, HD_CHILD: '1', FUZZ_N: String(Math.min(FUZZ_N, 300)) }), encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const good = r.status === 0;
    console.log('  ' + (good ? '○' : '×') + ' 時刻の決まりを ' + tz + ' にして実行：' + String(r.stdout || '').trim().split('\n')[0].trim());
    if (!good) { bad++; console.log(String(r.stdout || '').split('\n').slice(1, 14).join('\n')); if (r.stderr) console.log(String(r.stderr).slice(0, 2000)); }
  });
  if (bad) process.exit(1);
}
