/* 画面の点検（その4）：文字の色と背景の色の差（コントラスト）を調べる。足りない所だけを書き出す。{} なら、足りない所はない */
const { chromium } = require('playwright');
const BASE = (process.env.HD_ORIGIN || 'http://127.0.0.1:8770') + '/plus/index.html';
const check = () => {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map(s => parseFloat(s)); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const over = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
  const bgOf = el => { const stack = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (let i = stack.length - 1; i >= 0; i--) bg = over(stack[i], bg); return bg; };
  const out = {};
  document.querySelectorAll('#app *, .nav *, header *').forEach(el => {
    if (el.offsetParent === null) return;
    const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) return;
    const cs = getComputedStyle(el), fg0 = parse(cs.color); if (!fg0) return;
    const bg = bgOf(el), fg = over(fg0, bg);
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const fs = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700, large = fs >= 24 || (fs >= 18.66 && bold);
    const need = large ? 3 : 4.5;
    if (ratio < need) { const key = (el.className || el.tagName) + ' ' + cs.color + ' on rgb(' + [bg.r, bg.g, bg.b].map(Math.round).join(',') + ')'; out[key] = ratio.toFixed(2) + ' (need ' + need + ') e.g. ' + el.textContent.trim().slice(0, 14); }
  });
  return out;
};
let bad = 0; const show = (name, r) => { bad += Object.keys(r).length; console.log(name, JSON.stringify(r)); Object.entries(r).forEach(([k, v]) => console.log('NG   ' + name + ' :: ' + k + ' → ' + v)); };
(async () => {
  const b = await chromium.launch();
  const c = await b.newContext({ viewport: { width: 390, height: 800 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' });
  const p = await c.newPage();
  for (const url of ['?demo#advice', '?demo=moh-tsuzuku#advice', '?demo=kikinikui#advice', '?demo=gepant-12#advice', '?demo=ochitsuite-iru#advice', '?demo#record', '?demo#month', '?demo#doctor', '?demo#settings']) {
    await p.goto(BASE + url, { waitUntil: 'networkidle' });
    if (url === '?demo#advice') { show(url, await p.evaluate(check)); await p.click('[data-action="advice-all"]'); show(url + ' (all)', await p.evaluate(check)); continue; }
    show(url, await p.evaluate(check));
  }
  console.log(bad ? 'NG ' + bad + '件' : 'すべてOK');
  await b.close();
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAILED', e); process.exit(1); });
