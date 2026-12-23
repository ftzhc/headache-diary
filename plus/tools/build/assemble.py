"""今のアプリ（リポジトリ直下の index.html）から、写し（plus/index.html）を組み立てる。
直下のファイルは読むだけで、書き換えない。何度実行しても同じ結果になる。"""
import io, sys
src, dst, frag = sys.argv[1], sys.argv[2], sys.argv[3]
s = io.open(src, encoding='utf-8').read()
def rd(n): return io.open(frag + '/' + n, encoding='utf-8').read()
def rep(old, new, count=1):
    global s
    assert s.count(old) == count, (old[:80], s.count(old))
    s = s.replace(old, new)

# ---- 設定 ----
rep('''    title: "頭痛ダイアリー",
    version: "1.0.0",''', '''    title: "頭痛ダイアリー プラス",
    draftLabel: "下書き版",                    // タイトルの横に出す印（医師の確認が済んだら "" にすると消えます）
    printTitle: "頭痛ダイアリー",              // 印刷する記録表の見出し（印刷物にはアドバイスが入らないので、もとの名前のままにしています）
    version: "2.0.0-draft",''')
rep('''    nav: { record: "記録", month: "カレンダー", doctor: "医師に見せる", settings: "設定" },''',
    '''    nav: { record: "記録", month: "カレン|ダー", advice: "アド|バイス", doctor: "医師に|見せる", settings: "設定" },   // 「|」は、せまい画面で折り返してよい位置（画面には出ません）''')
rep('''    demoExit: "見本を終了する",''', '''    demoExit: "見本を終了する",
    demoPick: "見本の種類",
    demoDefault: "標準の見本",
    demoNote: "この見本について",
    demoUnknown: "指定された見本の例は見つかりませんでした。標準の見本を表示しています。",''')
rep('''  /* ■ 見本データ（アドレスの末尾に ?demo を付けたときに表示。保存はされません） */''',
    rd('advice_config.txt') + '''  /* ■ 見本データ（アドレスの末尾に ?demo を付けたときに表示。保存はされません）
     ?demo=（例のid） で、アドバイス確認用の例（下のほうの「見本の例」）に切り替わります。 */''')
rep('<meta name="apple-mobile-web-app-title" content="頭痛ダイアリー">', '<meta name="apple-mobile-web-app-title" content="頭痛ダイアリー＋">')
rep('''        "右上の「追加」を押すと、ホーム画面に「頭痛ダイアリー」のアイコンができます。",''',
    '''        "右上の「追加」を押すと、ホーム画面に「頭痛ダイアリー＋」のアイコンができます。",''')
rep('''      cautions: [
        "iPhoneでは、ホーム画面のアイコンから開いた記録と、Safariで開いた記録は別々に保存されます。追加したあとは、いつも同じアイコンから開いてください。",''',
    '''      cautions: [
        "iPhoneでは、ホーム画面のアイコンから開いた記録と、Safariで開いた記録は別々に保存されます。追加したあとは、いつも同じアイコンから開いてください。",
        "もとの「頭痛ダイアリー」をホーム画面のアイコンから使っていた方は、記録がこちらには出てきません。もとのアプリの「設定」→「ファイルに保存する」で書き出してから、こちらの「設定」→「読み込み」をすると、記録を移せます。",''')
# ページの題名・説明：下書き版であることを書き、検索に出ないようにする（医師の確認が済んだら noindex の行を消す）
rep('<title>頭痛ダイアリー</title>', '<title>頭痛ダイアリー プラス（下書き版）</title>\n<meta name="robots" content="noindex">')
rep('<meta name="description" content="頭痛の記録表（頭痛ダイアリー）。記録はこの端末の中だけに保存され、どこにも送信されません。">',
    '<meta name="description" content="頭痛の記録表と、記録をもとにしたセルフケアのアドバイス（下書き版）。記録はこの端末の中だけに保存され、どこにも送信されません。">')
rep("  document.title = C.app.title + '｜' + C.clinic.name;", "  document.title = C.app.title + (C.app.draftLabel ? '（' + C.app.draftLabel + '）' : '') + '｜' + C.clinic.name;")
rep("""    '<div class="ph"><div class="t">' + esc(C.app.title) + '<span>'""", """    '<div class="ph"><div class="t">' + esc(C.app.printTitle || C.app.title) + '<span>'""")
# アドレスの # のあとがこわれていても、画面が止まらないようにする
rep("  const h = decodeURIComponent(location.hash.replace(/^#\\/?/, ''));",
    "  let h = '';\n  try { h = decodeURIComponent(location.hash.replace(/^#\\/?/, '')); } catch (e) { h = ''; }")
# ほかのタブや、もとの頭痛ダイアリーで記録が変わったときは、保存されている最新の記録を読み直す
rep('''function loadData() {
  if (DEMO) return makeDemoData();
  try {
    const raw = localStorage.getItem(C.app.storageKey);
''', '''/* この画面が最後に読んだ・書いた保存の中身（ほかの画面が保存を変えたかどうかを見分けるため） */
let lastRaw = null;
function loadData() {
  if (DEMO) return makeDemoData();
  try {
    const raw = localStorage.getItem(C.app.storageKey);
    lastRaw = raw;
''')
rep('''    localStorage.setItem(C.app.storageKey, JSON.stringify(data));
    storageOk = true;''', '''    const out = JSON.stringify(data);
    localStorage.setItem(C.app.storageKey, out);
    lastRaw = out;
    storageOk = true;''')
rep('''window.addEventListener('pagehide', flushMemo);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushMemo(); });''',
'''window.addEventListener('pagehide', flushMemo);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushMemo(); });
/* ほかのタブや、もとの「頭痛ダイアリー」で記録が変わったときは、保存されている最新の記録を読み直す
   （古い画面のまま保存して、新しい記録を上書きしないため）。
   「この画面が最後に読んだ・書いた保存の中身（lastRaw）」とちがうときだけ読み直す。
   保存に失敗したあとは lastRaw が変わらないので、手元の記録はそのまま残る */
function reloadFromStorage() {
  if (DEMO) return;
  let raw;
  try { raw = localStorage.getItem(C.app.storageKey); } catch (e) { return; }
  if (raw === lastRaw) return;   // この画面が最後に読み書きした中身のままなら、何もしない（画面も作り直さない）
  const typing = !!memoTimer;   // メモを入力している途中は、入力中のメモを残して、ほかは保存されている記録に合わせる
  const memo = typing && data.days[route.date] ? data.days[route.date].memo : null;
  data = loadData();
  if (typing) { if (memo != null) ensureDay(route.date).memo = memo; return; }
  render();
}
window.addEventListener('pageshow', e => { if (e.persisted) { reloadFromStorage(); renderBanners(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reloadFromStorage(); });
window.addEventListener('storage', e => { if (e.key === C.app.storageKey || e.key === null) reloadFromStorage(); });''')
# 記録画面の注意書き：1日おきに飲む予防の薬もあるので、「毎日」に限らない書き方にする
rep('preventiveMedNote: "毎日決まって飲む予防の薬は、ここに書かなくてよいです。頭痛のときに飲んだ薬だけを記録してください。"',
    'preventiveMedNote: "予防のために決まって飲む薬（毎日・1日おきなど）は、ここに書かなくてよいです。頭痛のときに飲んだ薬だけを記録してください。"')
# 写しは、同じブラウザで開いたときに、もとのアプリと同じ記録を使う。消すときに気づけるよう、設定の説明に書く
rep('storageWhere: "保存先：このスマホ（この端末のブラウザの中）",',
    'storageWhere: "保存先：このスマホ（この端末のブラウザの中）。同じブラウザで開いたときは、もとの「頭痛ダイアリー」と同じ記録です。",')
rep('dangerDesc: "この端末に保存されているすべての記録を消します。先に「書き出し」をしておくと安心です。",',
    'dangerDesc: "この端末に保存されているすべての記録を消します。同じブラウザで使っている、もとの「頭痛ダイアリー」の記録も、いっしょに消えます。先に「書き出し」をしておくと安心です。",')
rep('disclaimer: "このページは記録用です。診断や治療の判断はできません。"',
    'disclaimer: "このページは、記録と、セルフケアの参考のためのものです。診断や治療の判断はできません。"')

# ---- 見た目 ----
rep('/* 折りたたみ */', rd('css_add.txt') + '/* 折りたたみ */')
rep('font-size:clamp(13px,3.8vw,16px);', 'font-size:clamp(12px,3.4vw,15px);')
rep('border-top:3px solid transparent;padding:4px 0 6px;display:flex;', 'border-top:3px solid transparent;padding:4px 3px 6px;min-width:0;display:flex;')   # タブが5つでも、となりの文字とくっつかないようにする
rep('--radius:12px;--nav-h:62px;', '--radius:12px;--nav-h:72px;')   # タブが5つになり、ラベルが2行になる分だけ高くする

# ---- 画面の骨組み ----
rep('<h1><span id="appTitle">頭痛ダイアリー</span><span class="clinic" id="clinicName"></span></h1>',
    '<h1><span id="appTitle">頭痛ダイアリー</span><span class="draft" id="draftLabel" hidden></span><span class="clinic" id="clinicName"></span></h1>')

# ---- 計算と見本の例のブロックを、本体の前に入れる ----
rep('''<script>
(function () {
'use strict';
const C = CONFIG, T = C.text, O = C.options, N = C.notices;''', rd('engine.txt') + rd('examples.txt') + '''<script>
(function () {
'use strict';
const C = CONFIG, T = C.text, O = C.options, N = C.notices, AD = C.advice;''')
rep("const DEMO = new URLSearchParams(location.search).has('demo');",
    "const DEMO = new URLSearchParams(location.search).has('demo');\nconst DEMO_ID = new URLSearchParams(location.search).get('demo') || '';")

# ---- 見本データ ----
rep('''function makeDemoData() {
  const d = emptyData();''', '''function makeDemoData() {
  const exm = DEMO_ID ? HDExamples.find(DEMO_ID) : null;
  if (exm) {   // アドバイス確認用の例
    const built = normalize({ days: exm.build(todayStr()).days }, true);
    built.settings.firstUseAt = new Date(Date.now() - 100 * 86400000).toISOString();
    built.settings.lastExportAt = new Date().toISOString();
    return built;
  }
  const d = emptyData();''')
rep("  const start = addMonths(today.slice(0, 7), -1) + '-01';", "  const start = addMonths(today.slice(0, 7), -3) + '-01';   // アドバイスは約3か月分を見るので、見本も3か月前から作る")

# ---- ルーティング・ナビ ----
rep("const VIEWS = ['record', 'month', 'doctor', 'settings', 'help'];", "const VIEWS = ['record', 'month', 'advice', 'doctor', 'settings', 'help'];")
rep("const ui = { optionalOpen: false, optionalTouched: false, newMedOpen: false, newMedDraft: '', pasteOpen: false, copyFallback: '' };",
    "const ui = { optionalOpen: false, optionalTouched: false, newMedOpen: false, newMedDraft: '', pasteOpen: false, copyFallback: '', adviceAll: false };")
rep('''/* ---------- ナビ・描画 ---------- */
const NAV_ICONS = {''', rd('view_advice.txt') + '''/* ---------- ナビ・描画 ---------- */
const NAV_ICONS = {
  advice: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1.1 2.2h5c.1-1 .5-1.7 1.1-2.2A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 19h5M10.5 21.5h3" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',''')
rep('''  $('#navButtons').innerHTML = ['record', 'month', 'doctor', 'settings'].map(v =>
    '<button type="button" data-action="nav" data-view="' + v + '" ' + (cur === v ? 'aria-current="page"' : '') + '>' + NAV_ICONS[v] + '<span>' + esc(T.nav[v]) + '</span></button>').join('');''',
'''  $('#navButtons').innerHTML = ['record', 'month', 'advice', 'doctor', 'settings'].map(v =>
    '<button type="button" data-action="nav" data-view="' + v + '" ' + (cur === v ? 'aria-current="page"' : '') + '>' + NAV_ICONS[v] + '<span>' + esc(T.nav[v]).replace(/\\|/g, '<wbr>') + '</span></button>').join('');''')
rep('''  if (DEMO) h += '<div class="banner demo"><div class="container"><span>' + esc(T.demoBanner) + '</span><button type="button" class="btn" data-action="demo-exit">' + esc(T.demoExit) + '</button></div></div>';''',
'''  if (DEMO) {
    h += '<div class="banner demo"><div class="container"><span>' + esc(T.demoBanner) + '</span>'
      + '<label class="demo-pick">' + esc(T.demoPick) + '<select data-change="demo-pick" autocomplete="off"><option value="">' + esc(T.demoDefault) + '</option>'
      + HDExamples.list.map(e => '<option value="' + esc(e.id) + '"' + (e.id === DEMO_ID ? ' selected' : '') + '>' + esc(e.title) + '</option>').join('') + '</select></label>'
      + (DEMO_ID && !HDExamples.find(DEMO_ID) ? '<span class="demo-unknown">' + esc(T.demoUnknown) + '</span>' : '')
      + '<button type="button" class="btn" data-action="demo-exit">' + esc(T.demoExit) + '</button></div></div>';
  }''')
rep('''  else if (route.view === 'doctor') html = viewDoctor(route.month);
  else if (route.view === 'settings') html = viewSettings();''', '''  else if (route.view === 'advice') html = viewAdvice();
  else if (route.view === 'doctor') html = viewDoctor(route.month);
  else if (route.view === 'settings') html = viewSettings();''')
rep("  go(el) { go(el.dataset.view, el.dataset.arg || ''); },", "  go(el) { go(el.dataset.view, el.dataset.arg || ''); },\n  'advice-all'() { ui.adviceAll = !ui.adviceAll; render(); window.scrollTo(0, 0); },")
rep("  else if (k === 'import-file') { const f = el.files && el.files[0]; if (f) readImportFile(f); el.value = ''; }",
    "  else if (k === 'import-file') { const f = el.files && el.files[0]; if (f) readImportFile(f); el.value = ''; }\n  else if (k === 'demo-pick') location.href = location.pathname + '?demo' + (el.value ? '=' + encodeURIComponent(el.value) : '') + '#advice';")
rep('''  $('#clinicName').textContent = C.clinic.name;
''', '''  $('#clinicName').textContent = C.clinic.name;
  const dl = $('#draftLabel');
  if (dl) { if (C.app.draftLabel) { dl.textContent = C.app.draftLabel; dl.hidden = false; } else dl.remove(); }
''')
io.open(dst, 'w', encoding='utf-8').write(s)
print('assembled', dst, len(s))
