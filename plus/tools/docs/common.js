/* plus/index.html の設定を読み込む（説明書きの数字を、設定から直接入れるため） */
const fs = require('fs'), vm = require('vm');
/* 読み込むページ：HD_HTML があればそれ。なければ、plus/index.html
   出力先：HD_OUT があればそれ。なければ、plus/ のフォルダ */
const path = require('path');
const PLUS = path.join(__dirname, '..', '..');
const SRC = process.env.HD_HTML || path.join(PLUS, 'index.html');
const OUT = (process.env.HD_OUT || PLUS).replace(/\/?$/, '/');
const html = fs.readFileSync(SRC, 'utf8');
const block = re => html.match(re)[1];
const ctx = vm.createContext({ console });
vm.runInContext(block(/<script>\s*(\/\*[\s\S]*?const CONFIG = \{[\s\S]*?)<\/script>/), ctx);
vm.runInContext(block(/<script id="advice-engine">([\s\S]*?)<\/script>/), ctx);
vm.runInContext(block(/<script id="advice-examples">([\s\S]*?)<\/script>/), ctx);
const CONFIG = vm.runInContext('CONFIG', ctx), H = ctx.HDAdvice, EX = ctx.HDExamples, A = CONFIG.advice;
const cls = id => A.medClasses.concat([A.unknownClass]).find(c => c.id === id);
const titleOf = id => id.indexOf('trigger_') === 0 ? 'きっかけ「' + CONFIG.options.triggers.find(t => 'trigger_' + t.id === id).label + '」' : A.cards[id].title.replace(/\{period\}/g, A.periodDays);
/* 記録の選択肢の、画面での呼び名（「強い」「少しあった」など） */
const painLabel = v => (CONFIG.options.painLevels.find(l => l.value === v) || {}).label || String(v);
const impactLabel = v => (CONFIG.options.impactLevels.find(l => l.value === v) || {}).label || String(v);
const effectLabel = id => (CONFIG.options.effects.find(e => e.id === id) || {}).label || id;
/* テストなどの結果の数字は、ここ1か所だけに書く（空のままなら、説明書きに数字は出ません）。
   実行のときに HD_TEST_NOTE／HD_MUT_NOTE で渡すこともできます。
   例：HD_TEST_NOTE="2026年12月10日：合計 ○件、不一致 0件" node build_readme.js */
const RESULTS = { tests: process.env.HD_TEST_NOTE || '', mutation: process.env.HD_MUT_NOTE || '' };
/* もとのアプリ（リポジトリ直下の index.html）の文。読むだけで、書きこみはしない。読めないときは、控えの文を使う */
const ROOT_SRC = process.env.HD_ROOT_HTML || path.join(PLUS, '..', 'index.html');
let rootHtml = '';
try { rootHtml = fs.readFileSync(ROOT_SRC, 'utf8'); } catch (e) { rootHtml = ''; }
function rootText(key, fallback) {
  const m = rootHtml.match(new RegExp('\\b' + key + ':\\s*"((?:[^"\\\\]|\\\\.)*)"'));
  return m ? m[1] : fallback;
}
/* 計算と画面の作りの「指紋」。説明書きのうち、手で書いた説明（カードを出す条件・出さない条件、画面の並び）は、
   下の CHECKED の版の作りを読んで書いた。指紋が変わったら、説明を見直してから、CHECKED を新しい値に直す。
   （設定の数字や文を変えただけでは、指紋は変わりません。数字と文は、設定から自動で入ります） */
const crypto = require('crypto');
const engineSrc = (html.match(/<script id="advice-engine">([\s\S]*?)<\/script>/) || [])[1] || '';
const viewSrc = (html.match(/\nfunction advItem\(c\)[\s\S]*?\nfunction renderNav\(/) || [''])[0];
const fingerprint = crypto.createHash('sha1').update(engineSrc).update(viewSrc).digest('hex').slice(0, 12);
const CHECKED = '387bb6b70cb3';   // 2026年12月10日に、この版の計算と画面の作りを読んで確かめた
function warnIfChanged() {
  if (fingerprint === CHECKED) return false;
  console.log('！ アドバイスの計算か、画面の作りが、説明書きを書いたときから変わっています（いまの指紋 ' + fingerprint + '／確かめた版 ' + CHECKED + '）。');
  console.log('   設定から取り出した数字と文は、いまの設定に合っています。手で書いた説明（カードを出す条件・出さない条件、画面の並び）は、見直してください。');
  console.log('   見直したら、common.js の CHECKED を「' + fingerprint + '」に直すと、この知らせは出なくなります。');
  return true;
}
/* 確認用の表示（すべてのアドバイスを表示する）で、「吐き気の記録があるときに足す文」が、しるし（reviewAlt）なしで出ているか。
   出ていれば、説明書きに一言そえる（アプリの側でしるしを付けるようにしたら、その一言は自動で消えます） */
const reviewNauseaPlain = (() => {
  try { const rv = H.allCards().find(c => c.id === 'effect_poor'), t = A.cards.effect_poor.tipNausea; return !!(rv && t && (rv.tips || []).indexOf(t) >= 0); }
  catch (e) { return false; }
})();
module.exports = { fs, CONFIG, H, EX, A, cls, titleOf, html, SRC, OUT, painLabel, impactLabel, effectLabel, RESULTS, rootText, fingerprint, warnIfChanged, engineSrc, viewSrc, reviewNauseaPlain };
