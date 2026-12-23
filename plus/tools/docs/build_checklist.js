/* plus/CHECKLIST.md と plus/CHECKLIST_根拠.md を作る。
   数字と文面は plus/index.html の設定から、根拠の文は調査結果（research/out/*.json）から入れる。
   照合（verify_*.json）で「訂正」となった文は訂正後の文を使い、「裏づけなし」となった文は載せない。
   読み込むページと出力先は common.js で決めている（HD_HTML、HD_OUT で変えられる）。 */
const { fs, CONFIG, H, EX, A, cls, OUT, html, painLabel, impactLabel, effectLabel, warnIfChanged, reviewNauseaPlain } = require('./common.js');
const RDIR = process.env.HD_RESEARCH || require('path').join(__dirname, '..', 'data') + '/';
const TOPICS = { A: 'A-moh', B: 'B-gepant-ditan', C: 'C-muh-acute-prevention', D: 'D-lifestyle-triggers', E: 'E-tth-patterns', F: 'F-regulation' };
const TOPIC_NAMES = { A: '薬の使いすぎによる頭痛の基準', B: 'ゲパント・ラスミジタン', C: '頭痛薬の使い方と予防の治療', D: '生活のヒント・きっかけ', E: '生理・朝・土日・痛み方', F: '制度（医療機器プログラム・広告など）' };
const readJson = p => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null);
const RES = {}, VER = {};
Object.keys(TOPICS).forEach(k => { RES[k] = readJson(RDIR + 'research_' + TOPICS[k] + '.json'); VER[k] = readJson(RDIR + 'verify_' + TOPICS[k] + '.json'); });

/* ---------- 設定から取り出す数字と文 ---------- */
const P = A.periodDays, M = A.moh, F = A.frequency, U = A.untreated, E = A.effect, L = A.late, T = A.trend, TR = A.trigger, MS = A.mens, W = A.weekend, MO = A.morning, AT = A.attack;
const SV = A.severe, PM = A.painMissing, X = A.text, ST = X.medStateTags;
const tri = cls('triptan'), sim = cls('simple'), com = cls('combo'), dit = cls('ditan'), gep = cls('gepant'), erg = cls('ergot'), opi = cls('opioid'), prv = cls('prevent'), kam = cls('kampo'), ant = cls('antiemetic'), oth = A.unknownClass;
const TITLE = CONFIG.app.title + (CONFIG.app.draftLabel ? '（' + CONFIG.app.draftLabel + '）' : '');
const card = id => { if (!A.cards[id]) throw new Error('カードがありません: ' + id); return A.cards[id]; };
const t = id => '「' + card(id).title.replace(/\{period\}/g, P) + '」';
const tag = X.levelTags;
const allCards = H.allCards();
const levelOf = id => tag[(allCards.find(c => c.id === id) || {}).level] || '';
const pct = x => Math.round(x * 100) + '%';
const q = s => { if (s == null || s === '') throw new Error('設定に文がありません（項目の中で引用している文）'); return '「' + s + '」'; };
const DEMO_URL = 'https://ftzhc.github.io/headache-diary/plus/';
const demoList = ids => ids.map(id => { const e = EX.list.find(x => x.id === id); if (!e) throw new Error('見本がありません: ' + id); return '[' + e.title + '](' + DEMO_URL + '?demo=' + id + '#advice)'; }).join('、');
const months = Math.round(M.sustainedWindows * P / 30);
const short = c => c.label.replace(/（.*/, '');
const limText = n => X.medTableLimit.replace('{limit}', n);
const nav = id => '「' + String(CONFIG.text.nav[id]).replace(/\|/g, '') + '」';
const mb = re => { const b = A.medBasics.find(x => re.test(x.head)); if (!b) throw new Error('medBasics に見出しがありません: ' + re); return b; };
const counted = A.medClasses.concat([oth]).filter(c => c.countTowardMoh && c.limitDays > 0);
const notCounted = A.medClasses.filter(c => !c.countTowardMoh);
const maxPain = Math.max.apply(null, CONFIG.options.painLevels.map(l => l.value));
const mohWordCheck = () => { const has = id => card(id).tips.concat(card(id).fact || []).join('').indexOf('薬の使いすぎによる頭痛') >= 0; if (!(has('moh_over') && has('moh_criteria') && !has('moh_sustained') && !has('moh_approach'))) throw new Error('項目10：言葉の出るカードが、説明とちがいます'); return ''; };
const exTri = tri.cautionDays - 1;   // 「目安に近い」の1日手前（項目12の例に使う）
const painFrom = v => '「' + painLabel(v) + '」' + (v < maxPain ? '以上' : '');
const classOf = name => H.classifyAll(name).map(id => cls(id).label).join('」と「');
/* アドバイスの文面に出てくる商品名（「商品名：〇〇」の形）と、「当院」という言葉があるか */
const adviceText = JSON.stringify(A);
const brandNames = [];
adviceText.replace(/商品名：([^）)」"、。]+)/g, (m, n) => { if (brandNames.indexOf(n) < 0) brandNames.push(n); return m; });
const usesTouin = /当院/.test(adviceText);
/* もとのアプリのことを書いた注意書き（設定の「使い方」の中） */
const aboutCount = (A.about || []).filter(s => /だけの日は入れていません|日数が合わないことがあります/.test(s));
const rootCaution = ((CONFIG.text.help || {}).cautions || []).find(s => /もとの「頭痛ダイアリー」/.test(s)) || '';

/* ---------- 根拠の文を取り出す ---------- */
const dropped = [];
function doiOf(s) {
  const m = (s || '').match(/10\.\d{4,9}\/[^\s（）；;，、。]+/);
  if (!m) return '';
  let d = m[0].replace(/[.,]+$/, '');
  while (/\)$/.test(d) && (d.match(/\(/g) || []).length < (d.match(/\)/g) || []).length) d = d.slice(0, -1);
  return d.replace(/[.,]+$/, '');
}
/* 調査の中だけで使っている番号（P-16、A05 など）は、読む人には意味がないので消す */
const IDRE = '(?:D-[GPW]\\d{2}|[GPW]-\\d{2}|[A-G]\\d{2})';
function stripIds(s) {
  return (s || '')
    .replace(new RegExp('（[^（）]*' + IDRE + '(?![0-9A-Za-z])[^（）]*）', 'g'), '')
    .replace(/^PubMedによると、/, '')
    .replace(/\s+/g, ' ').trim();
}
function cleanLoc(s) { return (s || '').replace(/。?PDF p\.[\d・p.]+ を画像で確認/g, '').replace(/（\s*）/g, '').replace(/（表(\d)\s*）/g, '（表$1）').trim(); }
function kindOf(c) {
  if (c.source_type === 'guideline2021') return 'g';
  if (c.source_type === 'pubmed') return 'p';
  return 'w';
}
const WEBRE = /WebSearch|検索結果|検索の結果|検索要約|検索抜粋|検索表示|検索ツール|原文未読|原本未読|未読/;
function kindOfText(citation, locator) {
  const s = (citation || '') + ' ' + (locator || '');
  if (/PMID/.test(s)) return 'p';
  if (WEBRE.test(s)) return 'w';
  if (/頭痛の診療ガイドライン\s*2021/.test(s)) return 'g';
  return 'w';
}
/* ref＝'A:A05'（調査の主張）／'BM:4'（照合で追加された主張。番号は1から） */
function evidence(ref) {
  const [tk, id] = ref.split(':');
  if (/^[A-F]M$/.test(tk)) {
    const k = tk[0], v = VER[k];
    if (!v) throw new Error('照合結果がありません: ' + ref);
    const m = v.missed[Number(id) - 1];
    if (!m) throw new Error('追加の主張がありません: ' + ref);
    return { ref, kind: kindOfText(m.citation, m.locator), text: m.statement, citation: m.citation, locator: m.locator, note: '', checked: true };
  }
  const r = RES[tk];
  if (!r) throw new Error('調査結果がありません: ' + ref);
  const c = r.claims.find(x => x.id === id);
  if (!c) throw new Error('主張がありません: ' + ref);
  if (c.source_type === 'background_unverified') { dropped.push(ref + '（資料で確認できていない）'); return null; }
  const out = { ref, kind: kindOf(c), text: c.statement, citation: c.citation, locator: c.locator, note: '', checked: false };
  const v = VER[tk] && VER[tk].verdicts.find(x => x.id === id);
  if (v) {
    out.checked = true;
    if (v.verdict === 'unsupported') { dropped.push(ref + '（照合で裏づけが取れなかった）'); return null; }
    if (v.verdict === 'corrected') {
      if (v.corrected_statement && v.corrected_statement !== out.text) { out.text = v.corrected_statement; out.textChanged = true; }
      if (v.corrected_citation) {
        out.citation = v.corrected_citation; out.locator = ''; out.newCitation = true;
        /* 訂正後の出典が論文（著者名で始まり、PMID がある）なら〔論文〕、検索の要約なら〔検索の要約のみ〕 */
        if (/^[A-Z][A-Za-z'’\-]+ [A-Z]{1,3}[,.]/.test(v.corrected_citation) && /PMID/.test(v.corrected_citation)) out.kind = 'p';
        else if (/検索|未読|未確認/.test(v.corrected_citation)) out.kind = 'w';
      }
      out.corrected = true;
    }
  }
  if (out.kind === 'w' && c.caveat) out.note = c.caveat;
  return out;
}
const KIND = { g: '〔ガイドライン〕', p: '〔論文〕', w: '〔検索の要約のみ〕' };
/* 調査のときの「同資料は」「同レビューは」などは、前の文を指す言い方。1つずつ読んでも通じるように直す */
function deRef(s, citation) {
  const c = citation || '';
  let out = s || '';
  if (/^Schytz/.test(c)) out = out.replace(/^同ガイドライン/, 'デンマーク頭痛学会のガイドライン');
  if (/^Steiner/.test(c)) out = out.replace(/^同資料/, '欧州頭痛連合ほかの資料');
  return out
    .replace(/^同(資料|ガイドライン|レビュー|研究|試験|解析)/, 'この$1')
    .replace(/^同じ台湾ガイドライン/, '台湾のガイドライン')
    .replace(/^同じ系統のラットMOHモデルで/, 'ラットのMOHモデルで');
}
const pmidOf = s => { const m = (s || '').match(/PMID[:：]?\s*(\d{6,9})/); return m ? m[1] : ''; };
const pubmedLink = id => '. [PubMed ' + id + '](https://pubmed.ncbi.nlm.nih.gov/' + id + '/)';
const noDoi = [];
/* 論文1本分の書誌（PMID などのかっこを消し、DOI のリンクを付ける） */
function paperOne(part) {
  const doi = doiOf(part), pmid = pmidOf(part);
  const cit = part
    .replace(/[（(][^（()）]*(?:PMID|PMCID|doi\.org|DOI)[^（()）]*[）)]/g, m => { const keep = (m.match(/抄録のみ確認|全文で確認|電子版[^。；;）)]*/g) || []).join('、'); return keep ? '（' + keep + '）' : ''; })
    .replace(/（?https?:\/\/doi\.org\/[^\s）)]+）?/g, '')
    .replace(/\s+/g, ' ').trim().replace(/[。.]$/, '');
  return { cit, doi, text: cit + (doi ? '. [doi:' + doi + '](https://doi.org/' + doi + ')' : pmid ? pubmedLink(pmid) : '') };
}
/* 調べたときの道具の名前や、言い切りの指示の形を、読む人むけの言い方に直す */
function tidy(s) {
  return s
    .replace(/WebSearch\s*の検索結果の?要約/g, '検索結果の要約')
    .replace(/WebSearch\s*検索要約/g, '検索結果の要約')
    .replace(/WebSearch\s*検索抜粋/g, '検索結果の抜粋')
    .replace(/WebSearch\s*の結果の要約/g, '検索結果の要約')
    .replace(/WebSearch\s*の結果/g, '検索の結果')
    .replace(/WebSearch/g, 'ウェブ検索')
    .replace(/院長側で原本確認が必要/g, '原本での確認が必要')
    .replace(/で院長が確認すること/g, 'での確認が必要')
    /* 「判定」は、このアプリの古い言い方と まぎれるので、資料の言葉（診断）に合わせる。意味は変えない */
    .replace(/診断基準を満たすか判定できない/g, '診断基準を満たすかどうかは決められない')
    .replace(/3周期の記録で判定した場合、次の3周期では25～30%で判定が変わりうる/g, '3周期の記録で診断した場合、次の3周期では25～30%で診断が変わりうる');
}
/* 照合で出典を直した行のうち、「注意」が直す前の出典のままだったものは、ここで書き直す（出典と合うように） */
const NOTE_FIX = {
  'B:W-11': '検索結果の要約で、米国添付文書の原文は読んでいない。安全性が確かめられていない範囲を示す記載で、18回まで安全という意味ではない。PubMed収載のレターにも「月18回を超えない」という推奨への言及がある。国内添付文書には同じ回数上限はないとされる。',
  'B:W-14': '検索結果の抜粋で、原文は読んでいない。同じ日の追加投与の可否、予防で毎日服用中の人の発作時の扱い、1日の上限は確認できていない。アクイプタ電子添文のMOHに関する記載の有無も確認できなかった。',
};
/* 「このガイドライン」が、すぐ上の行の資料を指さない行は、資料の名前に書きかえる */
const HEAD_FIX = {
  'BM:18': [/^(この|同)ガイドライン/, '日本頭痛学会のCGRP関連新規片頭痛治療薬ガイドライン（暫定版）'],
  'F:G12': [/^(この|同)ガイドライン/, '『頭痛の診療ガイドライン2021』'],
};
function evLine(e, i) {
  let src = '', tail = '';
  if (e.kind === 'g') {
    /* 場所（CQ の番号とページ）だけを残す。書名や出版社が入っているときは、そこまでを消す */
    const raw = e.locator || e.citation || '';
    src = '『頭痛の診療ガイドライン2021』' + cleanLoc(/頭痛の診療ガイドライン\s*2021/.test(raw) ? raw.replace(/^.*頭痛の診療ガイドライン\s*2021[』」]?[.．]?\s*(?:医学書院[;；]\s*2021[.．]?)?/, '') : raw);
  }
  else if (e.kind === 'p' && e.newCitation) {
    /* 訂正後の出典：「論文A／論文B。原文で確かめられなかった資料についての一文」の形 */
    const cut = e.citation.indexOf('）。');
    const papers = cut >= 0 ? e.citation.slice(0, cut + 1) : e.citation;
    tail = cut >= 0 ? e.citation.slice(cut + 2).trim() : '';
    const list = papers.split('／').map(paperOne);
    list.forEach(p => { if (!p.doi) noDoi.push(e.ref); });
    src = list.map(p => p.text).join('／');
  } else if (e.kind === 'p') {
    const doi = doiOf(e.locator) || doiOf(e.citation), pmid = pmidOf(e.locator) || pmidOf(e.citation);
    if (!doi) noDoi.push(e.ref);
    const cit = (e.citation || '').replace(/（?https?:\/\/doi\.org\/[^\s）)]+）?/g, '').replace(/[（(]PMID[^）)]*[）)]/g, '').replace(/\s+$/, '').replace(/[。.]$/, '');
    src = cit + (doi ? '. [doi:' + doi + '](https://doi.org/' + doi + ')' : pmid ? pubmedLink(pmid) + '（DOIの登録がない論文です）' : '');
  } else {
    src = [(e.citation || '').trim(), (e.locator || '').trim()].filter(Boolean).join('／');
  }
  let text = deRef(stripIds(e.text), e.citation);
  if (HEAD_FIX[e.ref]) { if (!HEAD_FIX[e.ref][0].test(text)) throw new Error('書きかえる言葉が見つかりません: ' + e.ref); text = text.replace(HEAD_FIX[e.ref][0], HEAD_FIX[e.ref][1]); }
  const note = NOTE_FIX[e.ref] ? NOTE_FIX[e.ref] : [stripIds(e.note), tail].filter(Boolean).join(' ');
  return tidy((i + 1) + '. ' + KIND[e.kind] + ' ' + text + (/[。）]$/.test(text) ? '' : '。') + '\n    - 出典：' + src.replace(/\s+/g, ' ')
    + (e.corrected ? (e.textChanged ? '\n    - 照合で文を直しました。' : '\n    - 照合で出典を直しました。') : '')
    + (note ? '\n    - 注意：' + note : ''));
}

/* ---------- 確認リストの項目 ---------- */
const G = [];   // 章
const items = [];
function group(title, lead) { G.push({ title, lead, from: items.length }); }
function item(o) { o.no = items.length + 1; o.key = 'k' + String(o.no).padStart(2, '0'); items.push(o); }
const DECIDED = '2026年12月10日';   // 院長のご判断をいただいた日
const lateFrom = s => String(parseInt(L.slotEnd[s], 10) + L.gapHours) + ':00';   // 「遅めの日」に数えはじめる時刻
const ditItems = A.medNew.items.filter(s => /ラスミジタン|運転/.test(s));
const ditCounted = !!(dit.countTowardMoh && dit.limitDays > 0);
if (ditCounted) throw new Error('項目3の説明は、ラスミジタンを日数の目安に入れない設定のときの文です。設定を戻したときは、項目3を書き直してください');
const gepItems = A.medNew.items.filter(s => /ゲパント|1年まで|何日飲んでも/.test(s) && !/ラスミジタン（商品名|ラスミジタンは|運転/.test(s));
const gepNames = gep.keywords.filter(k => /アクイプタ|アトゲパント/.test(k));
if (gepNames.length !== 2) throw new Error('項目5の説明は、アクイプタとアトゲパントを「ゲパント」に入れた設定のときの文です');
const restNewItems = A.medNew.items.filter(s => ditItems.indexOf(s) < 0 && gepItems.indexOf(s) < 0);
/* ラスミジタンの眠気・めまいと、車の運転についての文が、画面に入っているか */
const ditDrive = /運転/.test(A.medNew.items.join(''));
/* 「医師の指示どおりに」という言い方が、画面の文に残っているか（市販薬だけの方には合わない言い方） */
const saysAsDirected = /医師の指示どおりに/.test(adviceText);

/* 記録の画面にあるのに、計算で使っていないもの（計算の中に、その id が出てこないもの） */
const engineSrc = (html.match(/<script id="advice-engine">([\s\S]*?)<\/script>/) || [])[1] || '';
const usedInEngine = id => new RegExp("['\"]" + id + "['\"]").test(engineSrc);
const usedPainType = id => new RegExp("painType === ['\"]" + id + "['\"]").test(engineSrc);
if (!/painType === /.test(engineSrc)) throw new Error('計算部分の、痛み方の見方が変わっています（unusedRecords を見直してください）');
const unusedRecords = []
  .concat((CONFIG.options.symptoms || []).filter(o => !usedInEngine(o.id)).map(o => '症状の「' + o.label + '」'))
  .concat((CONFIG.options.painTypes || []).filter(o => !usedPainType(o.id)).map(o => '痛み方の「' + o.label + '」'))
  .concat(/\.memo/.test(engineSrc) ? [] : ['メモ']);
if (!engineSrc) throw new Error('計算部分が読めません');

group('A. 頭痛薬を飲んだ日数の目安', '薬の使いすぎによる頭痛（薬剤の使用過多による頭痛）に関わる部分です。');
item({
  title: '薬の種類ごとの、目安の日数', tags: ['ガイドライン'],
  decided: ['目安の日数（月10日、月15日）は、この案でよい、とのご判断です。'], done: true,
  short: `${tri.label}・${com.label}などは月${tri.limitDays}日以上、「${sim.label}」は月${sim.limitDays}日以上`,
  now: [
    `直近${P}日で、次の日数以上になると、表に「${ST.over}」のしるしを出します。`,
    counted.map(c => `${c.label}：${c.limitDays}日`).join('。') + '。',
    '数えるのは、飲んだ回数ではなく、飲んだ日数です。同じ日に何回飲んでも1日です。',
    `${notCounted.map(c => c.label).join('、')}は、この計算に入れていません。`,
    '画面での言い方は、項目{{画面での言い方}}を見てください。',
  ],
  why: [
    'ガイドラインにのっている、国際頭痛分類の表の日数です。',
    '複合鎮痛薬は、ガイドラインに「15日以上ではなく10日以上の服用で診断される」とあります。ご依頼の「複合鎮痛薬は10日以内」と、同じ10日という数字です。10日ちょうどの扱いは、項目{{画面での言い方}}を見てください。',
    'デンマークの学会の指針も、同じ日数で「使いすぎ」を決めています。',
  ],
  ask: [`日数（月${tri.limitDays}日、月${sim.limitDays}日）は、お返事をいただきました（${DECIDED}）。このままです。`],
  where: '`medClasses` の各行の `limitDays`。「' + oth.label + '」は `unknownClass` の `limitDays`。合わせた日数は `moh.multiLimitDays`（項目{{2種類以上を使ったときの}}）',
  demos: ['triptan-10', 'nsaids-12'],
  ev: ['A:A03', 'A:A05', 'A:A06', 'A:A07', 'A:A08', 'A:A21', 'A:A22', 'A:A36', 'A:A16', 'AM:29'],
});
item({
  title: '画面での言い方と、10日ちょうどの扱い（「10日以内」と「10日以上」のちがい）', tags: ['ガイドライン', '院長の判断'], top: true,
  decided: ['「月10日以上で注意」のままでよい、とのご判断です。表の言い方の確認が、残っています。'],
  short: `「${limText(tri.limitDays)}」と表示。${tri.limitDays}日ちょうどで「${ST.over}」`,
  now: [
    `表には「${limText(tri.limitDays)}」「${limText(sim.limitDays)}」のように表示します。`,
    `${tri.limitDays}日ちょうどになると、「${ST.over}」になります。`,
    `カードの「${X.factLabel}」には、たとえば次のように出ます。${q(X.mohItem.replace('{label}', tri.label).replace('{days}', tri.limitDays).replace('{limit}', tri.limitDays))}`,
    '「◯日まで飲んでよい」「◯日以内なら安心」という書き方は、どこにもしていません。',
  ],
  why: [
    'ガイドラインにある基準は、「1か月に10日以上」と「1か月に15日以上」です。10日ちょうどは、基準に当たります。',
    'ご依頼には「複合鎮痛薬は10日以内」とありました。「10日以内」を「10日までは目安の内側」と読むと、基準と1日ずれます。',
    `${DECIDED}に、院長から、「月10日以上で注意」のままでよい、とのお返事をいただきました。ガイドラインの書き方（10日以上で基準に当たる）と同じです。`,
    '「月14日まで」のような、上限に見える書き方もしていません。ガイドラインは、痛み止めを週に2〜3日使っている場合でも、薬の使いすぎによる頭痛が起こる可能性があるとしています。',
    'デンマークの学会の指針は、「月9日まで」「月14日まで」という書き方です。薬を減らしたあとの再開について、「月10日を超えない」と書いている資料もあります。',
  ],
  topAsk: 'ふだんの説明は「10日までは目安の内側」と「10日になったら注意」のどちらの意味か。まずここを教えてください。',
  ask: [
    `${tri.limitDays}日ちょうどの扱いは、お返事をいただきました（${DECIDED}）。${tri.limitDays}日ちょうどで「${ST.over}」になる、いまの形のままです。`,
    `表の言い方（「${limText('◯')}」）でよいか。`,
  ],
  where: '日数は `medClasses` の各行の `limitDays`、`unknownClass` の `limitDays`、`moh.multiLimitDays`。日数を変えたら、見本の例の日数と題も直す。言い方は `text.medTableLimit`、`text.mohItem`、`text.mohMulti`',
  demos: ['triptan-10', 'shihan-8'],
  ev: ['A:A05', 'A:A08', 'A:A21', 'C:C46', 'AM:6', 'A:A67', 'A:A68', 'A:A69', 'AM:27', 'A:A63'],
});
item({
  title: 'ラスミジタン（商品名：レイボー）の扱い', tags: ['院長の判断', '要確認'],
  decided: ['「MOHになりにくい」と書く、とのご判断です。日数の数え方は、ゲパントと同じ扱いにする、とのご判断です。文面と、電子添文の確認が、残っています。', 'はじめの案（「まだはっきりわかっていません」と書き、トリプタンと同じ月10日の枠で数える）から、変えました。'],
  short: '日数は表に出すが、目安の計算には入れない（ゲパントと同じ扱い）。「起こしにくいと考えられています」と説明',
  now: [
    '飲んだ日数は、表に出します。日数の目安はなく、使いすぎの計算にも入れません。ほかの頭痛薬と合わせた日数にも入れません。ゲパントと同じ扱いです。',
    `表の行の名前は「${dit.label}」です。行には、次の説明を出します。${q(dit.tableNote)}`,
    `合わせた日数の行やカードが出るとき、直近${P}日にラスミジタンの記録があれば、次の文を足します。${q(X.mohMultiNote)}`,
    `頭痛が月${F.chronicDays}日未満で、薬の日数に注意が出ていないとき、頭痛薬を飲んだ日がラスミジタンもふくめて月${M.manyDays}日以上あれば、${t('freq_prevent')}を出します（項目{{予防の治療を相談するめやす}}）。`,
    `「${A.medNew.title}」の説明文のうち、ラスミジタンにかかわるものは、次の${ditItems.length}つです。`,
    ...ditItems.map(q),
  ],
  why: [
    'ご依頼は「MOHになりにくい薬剤としてゲパントやレイボー」でした。',
    `${DECIDED}に、院長から、臨床的には「MOHになりにくい」と考えられている、とのお話がありました。そのご判断に合わせています。`,
    '下の資料は、はじめの案を作るときに調べたものです。参考として残します。',
    'ガイドライン2021には、ラスミジタンと薬の使いすぎによる頭痛の関係についての記載がありません。',
    '国際頭痛分類の表には、「その他の治療薬」を月10日以上、という区分があります。',
    '動物の実験では、スマトリプタンと同じような変化が出たという報告があります。',
    '長期の試験は、使う回数が少ない人が対象でした。月に平均7回以上の発作に使った人は、いませんでした。月10日近く使った場合の結果は、試験では調べられていません。',
    '日本の処方の記録の研究では、多い量の処方が2年つづく方が一部にいた、と報告されています。処方の量の記録なので、実際に飲んだ日数や、頭痛が増えたかどうかは、わかっていません。',
    '日本の研究の著者も、人で起こるかどうかは分かっていない、と書いています。',
    '電子添文に、薬の使いすぎによる頭痛についての注意があるとされています。これは検索の要約だけで、原本は確認できていません。',
    'そのため、「起こしにくいと考えられています」のあとに、「何日飲んでもよいという意味ではありません」の文を続けています。',
    ...(ditDrive ? [
      'ガイドライン2021に、ラスミジタンには浮動性めまいと傾眠の副作用がある、との記載があります。そのため、眠気・めまいと、車の運転についての文を入れました。',
      'ガイドライン2021には、米国では、飲んだあと8時間以内は車の運転などをしないよう注意されている、という記載もあります。日本の電子添文の記載は、原本を確認できていません。そのため、運転をひかえる時間の数字は、入れていません。',
    ] : []),
  ],
  ask: [
    `文面は、次の文でよいか。${q(A.medNew.items.find(s => /ラスミジタン（商品名/.test(s)))}`,
    '電子添文の、薬の使いすぎによる頭痛についての記載を、患者さんに案内する前に、原本でご確認ください。画面の文と食いちがう記載があれば、文を直します。【要確認】',
    ...(ditDrive ? ['眠気・めまいと、車の運転についての文の言い方。運転をひかえる時間の数字は、入れていません。電子添文の記載を、院長か薬剤師の方に、原本で確かめていただきたいです。【要確認】'] : []),
  ],
  where: '`medClasses` の `ditan` の行（`limitDays`、`cautionDays`、`countTowardMoh`、`tableNote`）と、`medNew.items`。トリプタンと同じ枠に戻すときは、`limitDays: 10`、`cautionDays: 8`、`countTowardMoh: true` にして、文も直す。合わせた日数にだけ入れるときは、`countTowardMoh: true`（`limitDays` は `0` のまま）。合わせた日数に入れるときは、どちらの場合も、`text.mohMultiNote` の文からラスミジタンを消す',
  demos: ['lasmiditan-10', 'awasete-nozoku'],
  ev: ['B:G-02', 'B:G-07', 'A:A11', 'B:P-02', 'B:P-03', 'B:P-16', 'B:P-17', 'B:P-18', 'B:P-25', 'BM:4', 'B:P-26', 'BM:5', 'B:P-28', 'B:P-29', 'BM:10', 'BM:11', 'B:W-02', 'B:W-03', 'B:W-15', 'BM:19', 'B:G-10', 'BM:13'],
});
item({
  title: 'ゲパント（商品名：ナルティーク、アクイプタ）の扱い', tags: ['ガイドライン', '論文', '院長の判断'],
  decided: ['この扱いでよい、とのご判断です。商品名を添えること、アトゲパント（商品名：アクイプタ）も入れることの、ご指示がありました。商品名の書き方と、資料の原文の確認が、残っています。'],
  short: '日数は表に出すが、目安の計算には入れない。「起こしにくいと考えられています」と説明',
  now: [
    '飲んだ日数は、表に出します。日数の目安はなく、使いすぎの計算にも入れません。',
    `表の行の名前は「${gep.label}」です。リメゲパント（商品名：ナルティーク）と、アトゲパント（商品名：アクイプタ）を、この種類に入れています。`,
    `表には、日数の目安のかわりに、次の説明を出します。${q(gep.tableNote)}`,
    `ほかの頭痛薬と合わせた日数にも入れません。合わせた日数の行やカードが出るとき、直近${P}日にゲパントの記録があれば、次の文を足します。${q(X.mohMultiNote)}`,
    `頭痛が月${F.chronicDays}日未満で、薬の日数に注意が出ていないとき、頭痛薬を飲んだ日がゲパントもふくめて月${M.manyDays}日以上あれば、${t('freq_prevent')}を出します。`,
    `頭痛が月${F.chronicDays}日以上のときは、かわりに${t('freq_chronic')}のカードを出します。`,
    `「${A.medNew.title}」の説明文は、次の${gepItems.length}つです。`,
    ...gepItems.map(q),
    ...(restNewItems.length ? [`説明の最後に、次の文を出します。${restNewItems.map(q).join('')}`] : []),
  ],
  why: [
    'ガイドライン2021に「慢性投与されてもMOHをきたさないことが明らかとなった」とあります。予防の薬としての試験についての文です。',
    '日本の試験の延長期では、薬の使いすぎによる頭痛の報告は0件でした。ただし、ほぼ1日おきに飲む使い方のデータです。',
    '発作のときに飲む長期の試験は、平均で月7〜8錠ほどでした。月10日以上飲んでも頭痛が増えないことを示したデータでは、ありません。',
    'トリプタンなどと直接くらべた試験は、見つかりませんでした。',
    '2026年の総説の本文は、関連は「はっきりしない」としています。',
    '一方で、米国の有害事象の報告の解析では、リメゲパントの報告の中で、薬の使いすぎによる頭痛が目立った、という報告があります。',
    '報告を集めた解析なので、薬が原因かどうかは、わかりません。1年をこえて使った場合に起こらないという証拠はない、という意見もあります。',
    'そのため、「起こしにくいと考えられています」に、「まだ十分にわかっていません」「何日飲んでもよいという意味ではありません」を組み合わせました。',
  ],
  ask: [
    `表の行の名前（「${gep.label}」）と、説明文の商品名の書き方で、よいか。`,
    'アトゲパント（商品名：アクイプタ）を発作のときに飲む使い方と、薬の使いすぎによる頭痛との関係についての資料は、調べられていません。',
    `根拠の一覧（この項目と、項目${'{{予防のために飲むゲパント}}'}、項目${'{{原本で確認できていない資料}}'}）にあるアトゲパントの資料は、予防のために飲む使い方についてのものと、承認や飲み方、学会のガイドラインについての検索の要約です。そのほかの根拠は、リメゲパント、ウブロゲパント（ゲパントの一種。日本での承認の状況は、確認できていません）と、ゲパント全体についてのものです。`,
    '日本頭痛学会の「CGRP関連新規片頭痛治療薬ガイドライン」のリメゲパントの項目を、原文でご確認ください。検索の要約では「誘発しにくい」「頻回なら治療方針を再検討」とされています。',
    'リメゲパント（商品名：ナルティーク）の電子添文に、薬の使いすぎによる頭痛についての記載があるかどうかは、確かめられませんでした。原本でご確認ください。',
  ],
  where: '`medClasses` の `gepant` の行。合わせた日数にだけ入れるときは `countTowardMoh: true`（`limitDays` は `0` のまま）。ゲパントだけの日数にも目安を付けるときは、さらに `limitDays: 10`、`cautionDays: 8`。文面は `medNew.items` と `tableNote`。合わせた日数に入れるときは、`text.mohMultiNote` の文からゲパントを消す（目安を付けるときは、`tableNote` の「日数の目安は決まっていません。」の文も直す）。変えたあとは、テストに、初期値と見くらべる確認の不一致が出ます',
  demos: ['gepant-12', 'awasete-nozoku'],
  ev: ['B:G-01', 'B:G-06', 'B:P-01', 'B:P-05', 'B:P-06', 'BM:1', 'B:P-08', 'B:P-09', 'BM:2', 'B:P-10', 'B:P-31', 'B:P-14', 'B:P-15', 'B:P-20', 'B:P-22', 'BM:6', 'B:P-23', 'B:W-07', 'B:W-08', 'B:W-09', 'BM:17', 'B:W-11'],
});
item({
  title: '予防のために飲むゲパント（ナルティーク、アクイプタ）', tags: ['院長の判断', '要確認'], top: true,
  short: '予防で飲む分は「書かなくてよい」と案内。記録された分は、頭痛のときの分と区別できない。今回、アクイプタの記録を「予防の薬」から「ゲパント」（頭痛薬として数える）に移した。行の名前にアクイプタを書くのに合わせた、こちらの判断',
  topAsk: 'このままにするか（書かなくてよい、の案内で足りる）、アクイプタを予防の薬に戻すか（頭痛のときに飲んだ分は数えなくなる。表の行の名前のアクイプタを残すかどうかも、あわせてお知らせください）。',
  topMore: () => [
    `予防のためにアクイプタを毎日（ナルティークを1日おきに）飲み、それを記録すると、頭痛のない月でも「${X.sumMed}」が30日（1日おきなら15日）と出て、${t('freq_prevent')}のカードが出ます。`,
  ],
  now: [
    `記録の画面に、次の注意書きを出しています。${q(CONFIG.notices.preventiveMedNote)}`,
    'リメゲパント（商品名：ナルティーク）や、アトゲパント（商品名：アクイプタ）を、予防のために決まって飲む分は、名前では区別できません。記録された分は、頭痛のときに飲んだものとして数えます。',
    `その場合、「${X.sumMed}」の日数には入ります。日数の目安の計算には入りません。`,
    `その場合、カードの出かたも変わります。記録が月${M.manyDays}日以上になると、${t('freq_prevent')}が出ます。`,
    `痛みの強さを入れずに薬だけ記録した日があると、${t('pain_missing')}が出ます。頭痛のない月でも、${t('no_headache')}は出ません。`,
    `「アクイプタ」「アトゲパント」という名前の記録は、「${gep.label}」として扱います。${DECIDED}に、「${prv.label}」から移しました。`,
    `予防のためにアクイプタを毎日飲んでいる方が、それを毎日記録すると、頭痛のない月でも、「${X.sumMed}」が30日と出ます。ナルティークを1日おきに飲んで記録すると、15日と出ます。`,
    `記録した時刻は、頭痛薬を飲んだ時刻として数えます。そのため、${t('late_intake')}（項目{{薬を飲むタイミング}}）が、出たり、出なくなったりします。`,
    `予防の分を夜に飲み、その日の薬の記録がそれだけの方は、午前や午後に「${painLabel(L.minPain)}」以上の頭痛があった日が、「遅めに飲んだ日」に数えられることがあります。その時間帯の終わりから${L.gapHours}時間以上あとの記録のときです（午前からなら${lateFrom('am')}以降、午後からなら${lateFrom('pm')}以降）。`,
    '朝に飲む分を記録している方は、その記録が、その日のはじめの頭痛薬として扱われます。あとから飲んだ頭痛薬が遅めでも、数えられません。',
    `${t('untreated')}（項目{{つらい頭痛の日に}}）は、出にくくなります。予防で飲んだ分の記録がある日は、つらい頭痛の日でも、「薬の記録がない日」に数えないためです。`,
    `直近${P}日のあいだ、毎日記録している方には、このカードは出ません。1日おきに記録している方にも、出ません。記録のない日は数えますが、頭痛薬を飲んだ日が多いと数えられ、予防の相談のカードなどが先に出るためです。`,
    `効き目の欄に記録すると、頭痛薬の効き目として数えます。「よく効いた」が少ないと、${t('effect_poor')}が出ます。`,
    'アクイプタについては、今回の変更から、こうなりました。ナルティークは、前からこうです。',
    'この項目には、見本がありません。上の数字と動きは、計算で確かめたものです。',
    `名前に「予防」と書きそえても、薬の名前が入っていれば、その薬の種類としても数えます。たとえば「リメゲパント 予防」は、「${classOf('リメゲパント 予防')}」の両方になり、頭痛薬を飲んだ日に入ります。`,
  ],
  why: [
    'リメゲパント（商品名：ナルティーク）には、発作のときに飲む使い方と、予防のために1日おきに飲む使い方がある、とされています。',
    'アトゲパント（商品名：アクイプタ）は、毎日飲む予防の薬として承認され、2026年11月に、発作のときに飲む使い方が追加された、とされています。院長からも、その旨のお話がありました。',
    'どれも検索の要約だけで、電子添文の原本は確認できていません。',
    '予防のために飲む分まで数えると、頭痛薬を飲んだ日が、実際より多く見えます。そのため「書かなくてよい」と案内しています。',
  ],
  ask: [
    '予防のゲパントを飲んでいる方への案内は、上の文のままでよいか。',
    `予防のためにアクイプタを毎日飲んでいる方への案内。毎日記録すると、${t('freq_prevent')}のカードが出ます。上に書いた、ほかのカードの変わり方もあります。記録の画面の注意書きだけで、足りるか。`,
    `「${A.medNew.title}」の文を、今回、次のように直しました。これでよいか。足した文：${q(A.medNew.items.find(s => /予防のために決まって飲む使い方/.test(s)))}「頭痛のときに」を足した文：${A.medNew.items.filter(s => /頭痛のときに/.test(s)).map(q).join('')}`,
    `薬の日数の表の、ゲパントの行の説明にも、「頭痛のときに」を足しました。${q(gep.tableNote)}`,
    '予防だけに使う方が多いなら、「アクイプタ」を「予防の薬」に戻す方法もあります。その場合、頭痛のときに飲んだ分は、日数に入りません。',
    `戻すと、アクイプタの記録は「${prv.label}」の行に出ます。表の行の名前「${gep.label}」と、合わせた日数の説明の文には、アクイプタの名前が残ります。行の名前にアクイプタを入れたのは、ご指示によるものです。戻すときは、残すか外すかも、お知らせください。`,
    '「予防」と書きそえた記録を、頭痛薬の日数から外すかどうか。外すには、計算の作り直しが必要です。',
  ],
  where: '「予防の薬」に戻すときは、`medClasses` の `gepant` の行の `keywords` から「アクイプタ」「アトゲパント」を消し、`prevent` の行に足す。戻すだけでは、`gepant` の行の `label` と `text.mohMultiNote` にアクイプタの名前が残る。外すかどうかは、院長に確かめてから直す。注意書きは `CONFIG.notices.preventiveMedNote`',
  demos: [],
  ev: ['AM:41', 'B:W-05', 'B:W-06', 'B:W-12', 'B:W-13', 'B:W-14', 'B:P-11', 'B:P-12', 'BM:18', 'B:P-13'],
});
item({
  title: '薬の名前からの種類分け（辞書）', tags: ['仮の値', '要確認'], top: true,
  short: `市販薬は一律に月${com.limitDays}日の枠。名前でわからない薬も月${oth.limitDays}日の枠。「バファリン」の枠は要確認`,
  now: [
    '薬の名前に入っている言葉で、種類を自動で分けます。言葉の一覧は、この項目の下のほうにのせました。読み取りの決まりと例は、[`README.md`](README.md) の「薬の名前の読み取り方」にあります。',
    `「市販」「イブ」「バファリン」などは、「${com.label}」（月${com.limitDays}日）にしています。`,
    `「ロキソニン」「カロナール」「アスピリン」などは、「${sim.label}」（月${sim.limitDays}日）にしています。`,
    `どの言葉にも当てはまらない薬は、「${oth.label}」として、少ないほうの目安（月${oth.limitDays}日）で数えます。`,
    `1つの名前に2つの薬を書いたときは、それぞれの種類として数えます。たとえば「イブとロキソニン」は、「${classOf('イブとロキソニン')}」です。`,
    `${kam.label}、${ant.label}、${prv.label}は、日数に数えません。`,
    `表には、記録された名前と、次の注意を出しています。${q(X.medTableNote)}`,
    'いまの辞書の言葉は、次のとおりです。薬剤師の方に、この一覧だけを見ていただくこともできます。',
    ...A.medClasses.filter(c => (c.keywords || []).length).map(c => '**' + c.label + '**　' + c.keywords.join('、')),
  ],
  why: [
    '市販薬には、カフェインなどを合わせた薬が多い、とガイドラインにあります。',
    '成分がわからないときは、少ないほうの目安で数えるほうが安全だと考えました。国際頭痛分類にも、「その他の治療薬」を月10日以上、という区分があります。',
    'ただし、「イブ」「バファリン」には、成分が1つだけの製品もあります。製品ごとの成分までは確認できていません。',
    `ガイドラインの薬の一覧では、アスピリン・ダイアルミネート配合（商品名：バファリン）は、NSAIDsの欄に入っています。NSAIDsの目安は月15日です。いまの辞書では、「バファリン」は月${com.limitDays}日の枠です。`,
  ],
  topAsk: '辞書の言葉と分け方を、院長か薬剤師の方に見ていただきたいです。とくに「バファリン」の枠。',
  ask: [
    '辞書の言葉と分け方を、院長か薬剤師の方に見ていただきたいです。いまの言葉は、上の「いまの設定」の終わりにあります。',
    `「バファリン」を月${com.limitDays}日の枠のままにするか、月${sim.limitDays}日の枠に移すか。`,
    `市販薬を一律に${com.limitDays}日の枠にしてよいか。`,
    'クリニックでよく処方する薬で、入っていない名前がないか。',
    `読み取りには限界があります。たとえば「ライブ」のように、たまたま「イブ」をふくむ名前は、「${classOf('ライブ')}」になります。ほかの例は \`README.md\` にあります。`,
  ],
  where: '`medClasses` の各行の `keywords`。当てはまらない薬の扱いは `unknownClass`。名前の区切りは `nameSeparators`、`nameJoinWords`',
  demos: ['shihan-8', 'fumei-kusuri', 'matomete'],
  ev: ['AM:1', 'AM:2', 'A:A15', 'A:A18', 'A:A19', 'A:A20', 'A:A21', 'A:A27', 'A:A28', 'A:A29', 'A:A31', 'A:A11'],
});
const exA = sim.limitDays - 3, exB = 1, exOk = exA > 0 && exA + exB >= M.multiLimitDays && exB < tri.limitDays;
item({
  title: '2種類以上を使ったときの、合わせた日数', tags: ['ガイドライン'],
  short: `合わせて月${M.multiLimitDays}日以上で「${ST.over}」`,
  now: [
    '目安の計算に入れる薬を2種類以上使い、どれも単独では目安より少ないとき、合わせた日数を見ます。同じ日は1日と数えます。',
    `合わせて月${M.multiLimitDays}日以上で「${ST.over}」、月${M.multiCautionDays}日以上で「${ST.approach}」です。`,
    `表には「${X.medRowMulti}」という行を足します。`,
    ...(exOk ? [`例。「${sim.label}」を${exA}日、「${tri.label}」を別の${exB}日に飲んだときは、合わせて${exA + exB}日なので「${ST.over}」になります。`] : []),
    'ゲパントなど、目安の計算に入れない薬だけを飲んだ日は、合わせた日数に入れません。',
  ],
  why: ['国際頭痛分類に、単独では当てはまらない複数の薬を合わせて月10日以上、という区分があります。'],
  ask: [`上の例のような場合にも「${ST.over}」と出してよいか。「${sim.label}」だけなら月${sim.limitDays}日の目安ですが、ほかの種類を1日でも使うと、合わせて月${M.multiLimitDays}日の目安になります。`],
  where: '`moh.multiLimitDays`、`moh.multiCautionDays`、`text.medRowMulti`',
  demos: ['fukusuu-11'],
  ev: ['A:A09', 'A:A10', 'A:A14', 'BM:15'],
});
item({
  title: `早めのお知らせ（「${ST.approach}」）`, tags: ['仮の値'],
  decided: ['早めに知らせる日数（月8日、月10日）は、この案でよい、とのご判断です。言い方の確認が、残っています。'],
  short: `月${tri.limitDays}日の枠は${tri.cautionDays}日、月${sim.limitDays}日の枠は${sim.cautionDays}日から知らせる`,
  now: [
    `月${tri.limitDays}日の枠の薬は${tri.cautionDays}日以上、月${sim.limitDays}日の枠の薬は${sim.cautionDays}日以上で、表に「${ST.approach}」のしるしを出し、${t('moh_approach')}のカードを出します。`,
    `合わせた日数は、${M.multiCautionDays}日以上で出します。`,
    'カードの文は、次のとおりです。',
    ...card('moh_approach').tips.map(q),
  ],
  why: [
    'この日数は、資料にある数字ではありません。このアプリで決めた目安です。',
    '参考にした記載。ガイドラインは、慢性片頭痛では使用日数を「週に2日以下」にすることが望ましいとしています。月にすると8〜9日です。',
    '緊張型頭痛では、「1週間のなかで2〜3日以上の使用は避ける」としています。',
    '「無理にがまんして減らそうとせず」と入れたのは、がまんをすすめる表示にしないためです。',
  ],
  ask: [`知らせる日数（月${tri.cautionDays}日、月${sim.cautionDays}日）は、お返事をいただきました（${DECIDED}）。このままです。下の「変えるとき」の3か所（\`cautionDays\` が2か所と、\`moh.multiCautionDays\`）をすべて \`0\` にすると、このお知らせは出ません。`, `「${ST.approach}」という言い方でよいか。`],
  where: '`medClasses` の各行の `cautionDays`、`unknownClass` の `cautionDays`、`moh.multiCautionDays`、`text.medStateTags`、`cards.moh_approach`',
  demos: ['shihan-8', 'nsaids-12', 'hetta-chuui'],
  ev: ['A:A62', 'A:A63', 'A:A64', 'A:A67', 'A:A68', 'A:A69', 'A:A70', 'BM:9'],
});
item({
  title: '期間の数え方と、「続いている」の決め方', tags: ['ガイドライン', '仮の値', '院長の判断'], top: true,
  short: `直近${P}日ずつ${M.sustainedWindows}つの期間。どの期間も「${ST.over}」なら「続いています」。薬の種類が入れ替わっても数える`,
  now: [
    `今日をふくむ直近${P}日、その前の${P}日、さらに前の${P}日の、3つの期間で数えます。暦の月ではありません。`,
    'それぞれの期間を、同じ決まりで見ます。どれかの種類が単独で目安以上か、2種類以上を合わせた日数が目安以上なら、その期間は「目安以上」です。',
    `${M.sustainedWindows}つの期間とも「目安以上」のとき、${t('moh_sustained')}のカードを出します。カードには、次の文が入ります。${q(X.mohSustained.replace('{months}', months))}`,
    '期間ごとに薬の種類が入れ替わっていても、「続いている」と数えます。たとえば、トリプタン、市販薬、トリプタンの順でも、続いているとみます。',
    `表のしるしは、種類ごとに決めます。その種類だけで、どの期間も目安以上だった行は「${ST.sustained}」です。薬が入れ替わったときの行は「${ST.over}」のままです。`,
    `合わせた日数の行は、続いている状態で、直近の期間が合わせた日数で目安以上のとき、「${ST.sustained}」になります。`,
  ],
  why: [
    '診断の基準は、「1種類以上の薬を、3か月をこえて定期的に」使いすぎていることです。薬の種類がずっと同じであることまでは、求めていません。',
    'そのため、種類が入れ替わっても「続いている」と数える案にしました。基準の文に合わせた案で、資料にこの数え方が書いてあるわけではありません。',
    `${P}日ごとに区切ること、${M.sustainedWindows}つの期間を「約${months}か月」とみることも、このアプリでの決めごとです。「3か月をこえて」と、ぴったり同じではありません。`,
    '使いすぎが始まってから頭痛が増えるまでの長さは、薬の種類によってちがう、という報告があります。',
    'デンマークの学会の指針は、基準は3か月で満たされるが、短い期間で頭痛が出た・悪くなった場合は、ほかの頭痛も考えるのが妥当としています。',
  ],
  topAsk: '薬の種類が入れ替わったときも「続いている」と数えてよいか。',
  ask: [
    '薬の種類が入れ替わったときも「続いている」と数えてよいか。',
    `${M.sustainedWindows}つの期間（${M.sustainedWindows * P}日）で「続いている」としてよいか。「3か月をこえて」に近づけるなら、期間を4つにする方法があります。`,
    '暦の月で数えるほうがよいか。暦の月にするには、作り直しが必要です。',
  ],
  where: '`periodDays`、`moh.sustainedWindows`、`text.mohSustained`、`text.medStateTags`。`moh.sustainedWindows` を4にすると、トリプタンの記録（項目{{薬を飲むタイミング}}、項目{{前兆}}）と吐き気の記録（項目{{薬の効き目}}）を見る範囲も、4つの期間に広がります。この確認リストと `README.md` の「3つの期間」という文も、合わせて直します',
  demos: ['moh-3kagetsu', 'irekawari'],
  ev: ['A:A03', 'A:A04', 'A:A14', 'A:A38', 'A:A53', 'AM:28', 'AM:29'],
});
item({
  title: '「薬の使いすぎによる頭痛」という言葉の出し方', tags: ['ガイドライン', '院長の判断'], top: true,
  short: `「${ST.over}」のカードと、いつも出す説明に、この言葉が入る。直近${P}日の頭痛が${F.chronicDays}日以上で、薬の「${ST.over}」が約${months}か月続くときは、正式な名前を添えたカードを出す`,
  now: [
    '呼び方は「薬の使いすぎによる頭痛」です。正式な名前「薬剤の使用過多による頭痛」を添えています。「薬物乱用頭痛」は使っていません。',
    `段階は4つです。${t('moh_approach')}（${levelOf('moh_approach')}）、${t('moh_over')}（${levelOf('moh_over')}）、${t('moh_sustained')}（${levelOf('moh_sustained')}）、${t('moh_criteria')}（${levelOf('moh_criteria')}）。`,
    `最後のカードは、頭痛が${F.chronicDays}日以上あり、目安以上が約${months}か月続くときだけ出ます。このとき、${t('freq_chronic')}と${t('moh_sustained')}のカードは出さず、1枚にまとめます。`,
    `最後のカード（${t('moh_criteria')}）の文は、次のとおりです。正式な名前を添えているのは、このカードだけです。`,
    ...card('moh_criteria').tips.map(q),
    '「薬の使いすぎによる頭痛」という言葉は、最後のカードのほかに、次の場所にも出ます。',
    `${t('moh_over')}のカードの1つ目の文。頭痛の日数に関係なく、直近${P}日が「${ST.over}」になると出ます。このカードの文は、次のとおりです。`,
    ...card('moh_over').tips.map(q),
    `いつも出す説明の「${mb(/増えてきたら/).head}」（項目{{「${X.medTitle}」の文面}}）と、ゲパント・ラスミジタンの文（項目{{ゲパント（商品名}}、項目{{レイボー）の扱い}}）。`,
    `${t('moh_sustained')}のカードには、この言葉を入れていません。文は次のとおりです。`,
    ...card('moh_sustained').tips.map(q),
  ],
  why: [
    '診断の基準は、頭痛が月15日以上あることと、3か月をこえる使いすぎの、両方です。',
    '基準には、もう1つ「ほかに最適な診断がない」があります。日数を数えるだけでは、基準を満たすかどうかは決められません。',
    '頭痛が月15日未満のときは、「使いすぎの状態」として区別する考え方があります。',
    '薬の使いすぎが、頭痛が増える原因なのか結果なのかは、議論があるとされています。そのため、「あなたの頭痛は薬のせいです」という書き方はしていません。',
    '「あなたは〇〇の可能性があります」という書き方は、医療機器プログラムの考え方に関わるおそれがあります。項目{{医療機器プログラム}}を見てください。',
    'そのため、一般的な説明の形にして、「診断ではありません」と受診のすすめを添えました。',
    `どの段階でも、がまんして減らすことはすすめていません。「${ST.over}」からは、次の文も入れています。${q(card('moh_over').tips.find(s => /自己判断/.test(s)))}`,
  ],
  ask: [
    '患者さんへの呼び方は「薬の使いすぎによる頭痛」でよいか。正式な名前の「薬剤の使用過多による頭痛」だけにする方法もあります。',
    `「${ST.over}」になっただけの方（頭痛が月${F.chronicDays}日未満の方）にも、この言葉を出してよいか。`,
    `${t('moh_sustained')}のカード（印は「${levelOf('moh_sustained')}」）には、この言葉を入れていません。${q(card('moh_sustained').tips[0])}と書いています。${mohWordCheck()}この言葉は、${t('moh_over')}のカードと、${t('moh_criteria')}のカードには出て、そのあいだのこのカードには出ません。この形でよいか。`,
  ],
  where: '`cards.moh_criteria`、`cards.moh_sustained`、`cards.moh_over`、`cards.moh_approach`',
  demos: ['moh-tsuzuku', 'moh-3kagetsu', 'triptan-10', 'shihan-8'],
  ev: ['A:A02', 'A:A03', 'FM:3', 'A:A12', 'A:A13', 'A:A17', 'AM:11', 'AM:21', 'A:A26', 'A:A40', 'A:A43', 'A:A44', 'A:A74', 'A:A75', 'A:A77'],
});
item({
  title: '薬の日数の表（置き場所と、記録された名前の行）', tags: ['院長の判断', '要確認'],
  short: `「${X.priorityTitle}」のすぐ下に表示。${A.medTableAlways.map(id => '「' + short(cls(id)) + '」').join('')}の行は0日でも出す`,
  now: [
    `「${X.priorityTitle}」のすぐ下に、${q(X.medTableTitle.replace('{period}', P))}の表を出します。みなさんに共通の説明より、上です。`,
    `直近${P}日に薬の記録が1つでもあれば、表を出します。${A.medTableAlways.map(id => '「' + cls(id).label + '」').join('')}の行は、0日でも出します。ほかの種類は、記録があるときだけ出します。`,
    `薬の記録がないときは、表のかわりに次の文を出します。${q(X.medTableNone.replace('{period}', P))}`,
    `行には、日数、目安の日数、しるし、記録された名前を出します。名前の行は、たとえば${q(X.medTableNames.replace('{names}', 'イミグラン'))}です。種類の名前と同じ名前は、出しません。`,
    '「トリプタン」が自分の「イミグラン」のことだと、わかるようにするためです。',
    '種類ごとに、次の説明を添えています。',
    ...A.medClasses.filter(c => c.tableNote).map(c => '**' + c.label + '**　' + c.tableNote),
    `説明のない種類のうち、日数の目安がない種類（${A.medClasses.filter(c => !c.tableNote && !(c.countTowardMoh && c.limitDays > 0)).map(c => '「' + c.label + '」').join('') || 'いまはありません'}）の行には、次の文を出します。${q(X.medTableNoLimit)}`,
    `表の下に、次の注意を出します。${q(X.medTableNote)}`,
  ],
  why: [
    '自分の日数は、共通の説明より先に見えるほうが、役に立つと考えました。',
    'ガイドラインは、頭痛ダイアリーから、頭痛の日数や薬を飲んだ日数がわかるとしています。',
    '種類の名前（トリプタン、ゲパントなど）は、患者さんには、なじみがないことがあります。そのため、記録された名前も出しています。ゲパントとラスミジタンは、行の名前にも商品名を添えています。',
  ],
  ask: [
    `表は「${X.priorityTitle}」のすぐ下に置いています。この場所でよいか。`,
    '記録がなくてもいつも出す行は、いまの選び方でよいか。',
    `種類の名前の言い方。たとえば「${sim.label}」が、患者さんに伝わるか。`,
    `「${opi.label}」という言い方を、言いかえるかどうか。「オピオイド」は、患者さんには、なじみのない言葉かもしれません。【要確認】`,
  ],
  where: '`medTableAlways`、`text.medTableTitle`、`text.medTableNames`、`text.medTableNone`、`text.medTableNoLimit`、`text.medTableNote`、`medClasses` の各行の `label` と `tableNote`。合わせた日数の行は `text.medRowMulti`、`text.mohMultiNote`',
  demos: ['lasmiditan-10', 'fukusuu-11'],
  ev: ['F:G01', 'F:G02'],
});

group('B. 頭痛薬の使い方', '「早めに、しっかり使う」ことと「日数を数える」ことを、同じ画面で案内しています。');
item({
  title: 'つらい頭痛の日に、薬の記録がない日（がまんしない、の案内）', tags: ['ガイドライン', '仮の値'], top: true,
  decided: ['頭痛や薬の日が多い方には出さず、予防の相談を先に案内する、という出し分けでよい、とのご判断です。文面などの細かい点は、まだ残っています。'],
  short: `生活に支障があったか、痛みが${painFrom(U.minPain)}だった頭痛の日で、薬の記録がない日が${U.minDays}日以上。頭痛が月${F.chronicDays}日以上のとき、薬の日数に注意が出ているときなどは出さない`,
  now: [
    `直近${P}日で、次の日が${U.minDays}日以上あると、${t('untreated')}を出します。印は「${levelOf('untreated')}」です。`,
    `頭痛があり、薬の記録が1件もない日のうち、生活への支障が「${impactLabel(U.minImpact)}」以上だった日か、痛みが${painFrom(U.minPain)}だった日。`,
    '次の (1)〜(3) のどれか1つに当てはまるときは、出しません。受診や、予防の治療の相談を、先に案内するためです。',
    `(1) 頭痛が月${F.chronicDays}日以上あるとき。`,
    `(2) 薬の日数に「${ST.approach}」以上の注意が出ているとき。`,
    `(3) 「頭痛薬を飲んだ日」と「薬の記録がないつらい日」を合わせて${U.maxSumDays}日以上になり、${t('freq_prevent')}のカード（項目{{予防の治療を相談するめやす}}）が出ているとき。`,
    `合わせて${U.maxSumDays}日以上でも、予防の相談のカードが出ないときは、このカードを出します。どちらの案内も出ない、ということがないようにするためです。`,
    `たとえば、痛みが「${painLabel(maxPain)}」で支障の記録がない日が${U.maxSumDays}日あり、薬の記録がないときです。`,
    ...(exTri + U.minDays >= U.maxSumDays && exTri + U.minDays < F.frequentDays && exTri < M.manyDays && exTri > 0 && F.impactDays > 1 ? [
      `頭痛薬を飲んだ日がある方にも出ます。たとえば、${short(tri)}を飲んだ日が${exTri}日あり、ほかに、痛みが「${painLabel(maxPain)}」で薬の記録がない日が${U.minDays}日あり、生活に支障があった日が${F.impactDays - 1}日以下のときです。`,
      `この${U.minDays}日にも飲むと、${short(tri)}は${exTri + U.minDays}日になり、「${ST.approach}」（月${tri.cautionDays}日以上、項目{{早めのお知らせ}}）に入ります。`,
    ] : []),
    `頭痛の強さを入れていない日や、頭痛がなかった日に飲んだ薬は、「頭痛薬を飲んだ日」には数えますが、頭痛の日には数えません。そのため、合わせた日数が${F.frequentDays}日以上でも、予防の相談のカードが出ずに、このカードが出ることがあります。`,
    '漢方薬、予防の薬、吐き気止めだけを記録した日は、「薬の記録がない日」に数えません。',
    '文は次のとおりです。',
    ...card('untreated').tips.map(q),
  ],
  why: [
    'ご依頼の「頭痛があるときは、頭痛薬をきちんと使って抑える（MUHを避ける）」にあたる部分です。',
    'ガイドラインは、トリプタンについて、「MOHのリスクを考慮しながらも、我慢服用は避け、できる限り早期服用をすること」という指導が望ましいとしています。',
    'ここでの「我慢服用」は、頭痛がひどくなるまで待ってから飲むことです。薬を飲まなかった日についての記載ではありません。',
    'ガイドラインは、生活に支障がある頭痛は積極的に治療すべき、としています。軽くて支障のない頭痛は、セルフケアで対処できるともしています。そのため、支障の記録を主な条件にしました。',
    '「MUH」は、提唱した研究者自身が、正式な診断名ではないと書いています。そのため、画面には「MUH」という言葉を出していません。',
    '早めに飲むことについての研究には方法の弱さがあり、薬の使いすぎにつながる心配は確かめられていない、とする総説があります。そのため、「早く飲めば慢性化を防げる」とは書いていません。',
    `頭痛の日が多い方では、ガイドラインは、予防の治療を中心にして、頭痛薬は最小限にするとしています。そのため、頭痛が月${F.chronicDays}日以上のとき、薬の日数に注意が出ているとき、合わせた日数が多くて予防の相談のカードが出ているときは、このカードを出しません。`,
    `日数（${U.minDays}日、${U.maxSumDays}日）と条件は、このアプリで決めた目安です。`,
  ],
  topAsk: '出す条件と、文面でよいか。ご依頼の「MUHを避ける」にあたる部分です。',
  topMore: () => [
    `全員に出る文${q(mb(/がまん/).body.split('。')[0] + '。')}の強さでよいか（項目${noOfTitle('「' + X.medTitle + '」の文面')}）。`,
    `同じ点が、「${X.basicTitle}」の文にもあります（項目${noOfTitle('「' + X.basicTitle + '」の文面')}）。`,
    `「遅めに飲んだ日」の問いかけを出すかどうか（項目${noOfTitle('薬を飲むタイミング')}）。`,
  ],
  ask: [
    `つらい日が${U.minDays}日以上で出す、という条件でよいか。`,
    `頭痛薬を飲んだ日と合わせて${U.maxSumDays}日以上で、予防の相談のカードが出ている方には、このカードを出しません。この線引きでよいか。${U.maxSumDays}日のままにする、日数を変える、この条件をやめる、という方法があります。`,
    `予防の相談のカードが出ていない方には、合わせて${U.maxSumDays}日以上でも出します。${short(tri)}${exTri}日と、薬の記録がない強い頭痛${U.minDays}日があり、生活に支障があった日が${F.impactDays - 1}日以下の方などです。この場合にも出してよいか。出さずに予防の相談を案内する、文を1つ足す、という方法もあります。どちらも、計算の作り直しが必要です。`,
    '漢方薬、予防の薬、吐き気止めだけを記録した日は、「薬の記録がない日」に数えません。予防の薬を毎日記録している方には、このカードは出ません。これでよいか。',
    '薬を飲んだのに書き忘れた日と、区別ができません。見出しは「がまんした」と決めつけない形にしました。それでも、このカードを出してよいか。',
    '医師から飲む日数を決められている患者さんにも、同じ文が出ます。このままでよいか。4つ目の文で、医師の指示を優先するよう伝えています。',
    `文面の強さ。はじめの文は、${q(card('untreated').tips[0])}です。ご依頼の「頭痛薬をきちんと使って抑える」というお考えと、強さが合っているか。`,
    ...(saysAsDirected ? ['「医師の指示どおりに」という言い方は、市販薬だけを使っている方には合わないかもしれません。'] : []),
  ],
  where: '`untreated`、`cards.untreated`。(3) の条件をやめるときは、`untreated.maxSumDays` を `periodDays` より大きい数（たとえば `31`）にします。`0` にはしないでください',
  demos: ['gaman', 'shishou-gaman', 'gaman-dasanai', 'tsuyoi-kusuri-nashi'],
  ev: ['C:C27', 'C:C26', 'C:C31', 'C:C32', 'C:C30', 'C:C05', 'C:C06', 'C:C01', 'C:C02', 'C:C03', 'C:C07', 'CM:9', 'CM:10', 'CM:11', 'CM:2'],
});
item({
  title: '強い頭痛が、何日も続いたとき', tags: ['ガイドライン', '仮の値'],
  short: `痛みが「${painLabel(maxPain)}」日が${SV.minRunDays}日以上続くと「${levelOf('severe_long')}」`,
  now: [
    `痛みが「${painLabel(maxPain)}」と記録された日が、${SV.minRunDays}日以上続いていると、${t('severe_long')}を出します。印は「${levelOf('severe_long')}」です。`,
    `直近${P}日にかかる連続を見ます。期間の前から続いている分も数えます。`,
    'いまも続いているのか、もう終わったのかは、区別していません。',
    '文は次のとおりです。',
    ...card('severe_long').tips.map(q),
  ],
  why: [
    'ガイドラインは、重い頭痛が72時間をこえて続くものを、片頭痛発作重積と説明しています。',
    `72時間は3日です。記録は日ごとなので、「${painLabel(maxPain)}」日が${SV.minRunDays}日続いた記録を、3日をこえて続いたものとみました。${SV.minRunDays}日という数字は、このアプリで決めた目安です。`,
    '頭痛のパターンの変化や、だんだん進む頭痛は、ほかの病気がないか調べる目安とされています。',
  ],
  ask: [
    `${SV.minRunDays}日以上、という日数でよいか。\`0\` にすると、この表示は出ません。`,
    '過去の記録だけで出る場合があります。「続いていました」という過去の形の文でよいか。',
  ],
  where: '`severe.minRunDays`、`cards.severe_long`',
  demos: ['tsuyoi-tsuzuku'],
  ev: ['CM:4', 'CM:24', 'CM:3'],
});
item({
  title: '薬の効き目', tags: ['ガイドライン', '仮の値'],
  short: `効き目の記録が${E.minRated}回以上ある薬で、「${effectLabel('good')}」が${E.okDen}回中${E.okNum}回に満たない`,
  now: [
    `直近${E.lookbackDays}日の記録を、薬の名前ごとに数えます。頭痛のときに飲む薬だけが対象です。`,
    `効き目の記録が${E.minRated}回以上ある薬で、「${effectLabel('good')}」が${E.okDen}回中${E.okNum}回の割合に満たないとき、${t('effect_poor')}を出します。印は「${levelOf('effect_poor')}」です。`,
    `当てはまる薬がなく、記録が${E.minRated}回以上ある薬があるときは、「${X.goodTitle}」に${t('effect_good')}を出します。`,
    `${t('effect_poor')}のカードの文は、次のとおりです。`,
    ...card('effect_poor').tips.map(q),
    `吐き気の記録がある方には、次の文を足します。${q(card('effect_poor').tipNausea)}`,
    `薬の日数に注意が出ている方には、1つ目の文を、次の文に替えます。${q(card('effect_poor').tipOveruse)}`,
    `${t('effect_good')}のカードの文は、次のとおりです。${card('effect_good').tips.map(q).join('')}`,
    `「${effectLabel('good')}」の目安は、「${X.medTitle}」（項目{{「${X.medTitle}」の文面}}）の中で、次の文で伝えています。${q(mb(/効き目/).body)}`,
    ...(card('effect_good').tipsOveruse ? [`薬の日数に注意が出ている方には、${t('effect_good')}のカードの最初に、次の文を足します。${card('effect_good').tipsOveruse.map(q).join('')}`] : []),
    '数えているのは、記録の回数です。同じ発作で2回飲んで2回記録すると、2回と数えます。',
  ],
  why: [
    'ガイドラインに、明確なエビデンスはないが「3回は効果を試すのが一般的」という記載があります。',
    '「3回の発作のうち少なくとも2回で有効か」は、ガイドラインが紹介している、フランス頭痛学会の指標です。日本のガイドラインの推奨文ではありません。',
    `この2つを参考に、記録が${E.minRated}回以上あることと、${E.okDen}回中${E.okNum}回の割合を、条件にしました。条件は、このアプリで決めた目安です。`,
    '効き目は「服用2時間後の頭痛の消失または明らかな軽減」で判断するのが一般的、とされています。',
    'ガイドラインの数え方は「発作」ごとです。このアプリは「記録」ごとなので、同じではありません。',
    '片頭痛の方の約3分の1は、トリプタンが効きにくいとされています。そのため「飲み方のせいとは限りません」と入れました。',
  ],
  ask: [
    `「${effectLabel('some')}」を、効いていない側に数えてよいか。いまは「${effectLabel('good')}」だけを、効いた側に数えています。`,
    '吐き気止めは、ガイドラインの表で、保険適用外の印が付いています。吐き気止めにふれる文を、このまま出してよいか。',
  ],
  where: '`effect`、`cards.effect_poor`、`cards.effect_good`',
  demos: ['kikinikui', 'kusuri-goto', 'ochitsuite-iru'],
  ev: ['C:C15', 'C:C17', 'C:C19', 'C:C20', 'C:C14', 'C:C29', 'C:C13', 'CM:18', 'CM:27'],
});
item({
  title: '薬を飲むタイミング（遅めの日）', tags: ['ガイドライン', '仮の値', '院長の判断'],
  short: `痛みが「${painLabel(L.minPain)}」以上だった時間帯の終わりから${L.gapHours}時間以上あとに飲んだ日が${L.minDays}日以上。問いかけの形で表示`,
  now: [
    `痛みが「${painLabel(L.minPain)}」以上になった時間帯の終わりから${L.gapHours}時間以上あとに、その日はじめての頭痛薬を飲んだ日を数えます。午前の終わりは${L.slotEnd.am}、午後の終わりは${L.slotEnd.pm}です。`,
    `直近${P}日で${L.minDays}日以上あると、${t('late_intake')}を出します。印は「${levelOf('late_intake')}」です。見出しは、問いかけの形にしています。`,
    `薬の日数に「${ST.approach}」以上の注意が出ているときと、頭痛が月${F.chronicDays}日以上あるときは、このカードを出しません。受診や、予防の治療の相談を、先に案内するためです。`,
    `${t('effect_poor')}のカードがあるときは、このカードのかわりに、その中に1行で出します。${q(card('effect_poor').factLate.replace('{hours}', L.gapHours).replace('{period}', P).replace('{n}', '◯'))}`,
    `この1行は、薬の日数に注意が出ているときや、頭痛が月${F.chronicDays}日以上あるときにも出ます。薬の日数に注意が出ているときは、同じカードの1つ目の文${q(card('effect_poor').tips[0])}を、${q(card('effect_poor').tipOveruse)}に入れ替えます。`,
    `頭痛が月${F.chronicDays}日以上でも、薬の日数に注意が出ていないときは、1つ目の文を入れ替えません。この1行には、時刻についての注意の文は付きません。`,
    '時刻の入っていない頭痛薬がある日は、数えません。夜に始まった頭痛も、対象にしていません。',
    '文は次のとおりです。1つ目の文で、時刻についての注意を伝えています。',
    ...card('late_intake').tips.map(q),
    ...(card('late_intake').tipsTriptan ? ['3つの期間のどこかにトリプタンの記録がある方には、次の文を足します。', ...card('late_intake').tipsTriptan.map(q)] : []),
  ],
  why: [
    'ガイドラインは、トリプタンは軽いうちか、始まって1時間くらいまでが効果的としています。',
    '記録は「午前・午後・夜」の3つの枠なので、正確な時間はわかりません。はっきり遅い日だけを数える形にしました。数え方は、このアプリでの決めごとです。',
    '薬の時刻には、記録したときの時刻が入ります。あとからまとめて記録すると、実際より遅く見えます。',
    '早めに飲むことには、薬を飲む日が増える心配もある、とする総説があります。そのため、薬の日数に注意が出ているときは、このカードを出しません。',
  ],
  ask: [
    'この表示を出すかどうか。出さない設定にもできます（`late.minDays` を `0`）。',
    '出す場合、この数え方と、問いかけの形でよいか。',
    `効きにくい薬のカードの中の1行を、薬の日数に注意が出ているときにも出してよいか。出さないようにするには、計算の作りを直す必要があります。`,
  ],
  where: '`late`、`cards.late_intake`、`cards.effect_poor` の `factLate`',
  demos: ['osome', 'kikinikui'],
  ev: ['C:C24', 'C:C18', 'C:C26', 'C:C09', 'C:C10', 'C:C11', 'C:C08', 'CM:9', 'CM:10', 'CM:11'],
});
item({
  title: `「${X.medTitle}」の文面`, tags: ['ガイドライン'],
  short: `いつも出す${A.medBasics.length}項目`,
  now: ['記録に関係なく、いつも表示します。', ...A.medBasics.map(b => '**' + b.head + '**　' + b.body), `この下に出す「${A.medNew.title}」の文は、項目{{レイボー}}と項目{{ゲパント（商品名}}にのせています。`],
  why: [
    '早めに飲むこと、日数で数えること、3か月という期間は、ガイドラインの記載にもとづきます。',
    '「がまんしすぎない」は、ガイドラインの、生活に支障がある頭痛は積極的に治療すべき、という記載などをもとにした、このアプリの言い方です。',
    '量や回数の数字は入れていません。「処方のときの指示と薬の説明書に従ってください」としています。',
    '「痛くなる前や、毎日決まった時間に飲む薬ではありません」は、頭痛薬を予防の薬のように使わないための文です。',
    '妊娠中は、使える薬がちがうとガイドラインにあります。薬の名前は書かず、「医師や薬剤師に確認」としています。',
  ],
  ask: [
    `文面。とくに、「${mb(/がまん/).head}」の文の強さ。ご依頼の「頭痛薬をきちんと使って抑える」というお考えと、合っているか。飲む日が多くなってきた方への一文も、いっしょに入れています。`,
    ...(saysAsDirected ? ['「医師の指示どおりに」は、市販薬だけを使っている方には合わないかもしれません。'] : []),
  ],
  where: '`medBasics`',
  demos: [],
  ev: ['C:C18', 'C:C21', 'C:C22', 'C:C27', 'C:C28', 'C:C31', 'C:C32', 'A:A39', 'A:A60', 'CM:5', 'CM:6', 'AM:6'],
});
item({
  title: '前兆（チカチカ）の記録があるとき', tags: ['ガイドライン'],
  short: 'トリプタンの記録がある方に、前兆のあいだは効きにくいことがある、と案内',
  now: [
    `直近${P}日に前兆の記録が1日以上あると、${t('aura_note')}を出します。印は「${levelOf('aura_note')}」です。頭痛のない日の前兆も数えます。`,
    ...card('aura_note').tips.map(q),
    '3つの期間のどこかにトリプタンの記録がある方には、次の文を足します。',
    ...card('aura_note').tipsTriptan.map(q),
  ],
  why: [
    'ガイドラインは、前兆のあいだにトリプタンを使っても「支障はないが、無効である可能性がある」としています。',
    `${q(card('aura_note').tips.find(s => /薬局/.test(s)))}という文は、前兆のある片頭痛では、エストロゲンをふくむ経口避妊薬が原則禁忌とされているためです。画面には、薬の名前は出していません。`,
  ],
  ask: [
    `主治医が、前兆のときに飲むよう指示している患者さんの扱い。最後に、次の文を入れています。${q(card('aura_note').tipsTriptan.find(s => /指示/.test(s)))}`,
    '経口避妊薬について、具体的に書くかどうか。',
  ],
  where: '`cards.aura_note`',
  demos: ['zencho'],
  ev: ['C:C24', 'C:C25', 'X:pill'],
});

group('C. 受診と、予防の治療の相談', '');
item({
  title: '頭痛が月の半分以上あるとき', tags: ['ガイドライン'],
  decided: ['頭痛が月15日以上で受診をすすめる、という案でよい、とのご判断です。'], done: true,
  short: `頭痛が${F.chronicDays}日以上で「早めに受診」`,
  now: [
    `直近${P}日で頭痛があった日が${F.chronicDays}日以上のとき、${t('freq_chronic')}を出します。印は「${levelOf('freq_chronic')}」です。`,
    '薬の日数が目安以上の状態も続いているときは、項目{{という言葉の出し方}}のカードにまとめます。',
    '痛みの強さが入っている日だけを、頭痛の日に数えます。',
    '文は次のとおりです。',
    ...card('freq_chronic').tips.map(q),
  ],
  why: [
    '慢性片頭痛と、薬の使いすぎによる頭痛の基準が、どちらも月15日以上だからです。',
    'ガイドラインは、慢性片頭痛の診断には、少なくとも1か月の頭痛ダイアリーの記録が必要としています。',
  ],
  ask: [`日数（月${F.chronicDays}日以上）は、お返事をいただきました（${DECIDED}）。このままです。`],
  where: '`frequency.chronicDays`、`cards.freq_chronic`',
  demos: ['zutsuu-16'],
  ev: ['C:C39', 'A:A02', 'A:A13', 'A:A38'],
});
item({
  title: '予防の治療を相談するめやす', tags: ['ガイドライン', '論文', '仮の値'], top: true,
  decided: ['頭痛が月10日以上、または支障のあった日が月3日以上、という案でよい、とのご判断です。支障の数え方などの確認が、残っています。'],
  short: `頭痛が${F.chronicDays}日未満で、薬が「${ST.over}」でないとき。頭痛${F.frequentDays}日以上か、支障${F.impactDays}日以上。薬の日数に注意が出ていなければ、頭痛薬${M.manyDays}日以上でも出す`,
  now: [
    `頭痛が${F.chronicDays}日未満で、薬が「${ST.over}」でないとき、次の (1)〜(3) のどれか1つに当てはまると、${t('freq_prevent')}を出します。印は「${levelOf('freq_prevent')}」です。`,
    `(1) 頭痛があった日が${F.frequentDays}日以上。`,
    `(2) 生活に支障があった日が${F.impactDays}日以上。支障が「${impactLabel(1)}」の日も数えます。頭痛の強さが入っていない日や、頭痛がなかった日に、支障だけが記録されていれば、その日も数えます。`,
    `(3) 薬の日数に注意が出ていなくて、頭痛薬を飲んだ日が${M.manyDays}日以上。ゲパントだけを飲んでいる場合などです。`,
    `カードの「${X.factLabel}」には、当てはまった条件の日数を出します。`,
    'カードの文は次のとおりです。',
    ...card('freq_prevent').tips.slice(0, -1).map(q),
    `すでに予防の治療を受けている方のために、次の文を入れています。${q(card('freq_prevent').tips[card('freq_prevent').tips.length - 1])}`,
  ],
  why: [
    'ガイドラインの推奨は、「片頭痛発作が月に2回以上、あるいは生活に支障をきたす頭痛が月に3日以上」です。',
    '「月に2回以上」は、当てはまる方がとても多くなると考えました。記録からは、発作の回数も数えにくいです。',
    'そのため使わず、「支障が3日以上」を使いました。これは、このアプリでの決めごとです。',
    `頭痛${F.frequentDays}日以上は、このアプリで決めた目安です。月10日以上の頭痛が、慢性化の予測因子だったという研究を参考にしました。`,
    'ほかの考え方。ガイドラインの紹介によると、米国頭痛学会は月4日以上、カナダ頭痛学会は月8日をこえる場合（薬の使いすぎのおそれがあるとき）を挙げています。',
  ],
  ask: [
    `頭痛の日数の条件（月${F.frequentDays}日以上）と、支障のあった日の条件（月${F.impactDays}日以上）は、お返事をいただきました（${DECIDED}）。このままです。`,
    `支障は「${impactLabel(1)}」から数えてよいか。「${impactLabel(2)}」だけにする、頭痛のあった日だけにする、という方法もあります。どちらも、計算の作り直しが必要です。`,
    `薬を飲んだ日と、薬の記録がないつらい日が、合わせて${U.maxSumDays}日以上あり、このカードが出ているときは、「薬の記録がない日」のカード（項目{{つらい頭痛の日に}}）を出しません。合わせて${U.maxSumDays}日以上でも、このカードが出ていないときは、項目{{つらい頭痛の日に}}のカードを出します（項目{{つらい頭痛の日に}}の (1)(2) に当てはまるときは、出しません）。この出し分けでよいか。`,
    `日数の条件を「使わない」にしたり、大きくしたりすると、このカードが出ない方が増えます。その方には、「薬の記録がない日」のカードが出ることがあります。たとえば、頭痛の日数の条件を使わないと、${short(tri)}${exTri}日と、薬の記録がない強い頭痛${exTri}日があり、生活に支障があった日が${F.impactDays - 1}日以下の方に出ます（支障があった日が${F.impactDays}日以上あれば、予防の相談のカードが出ます）。`,
  ],
  where: '`frequency.frequentDays`、`frequency.impactDays`、`moh.manyDays`（どれも `0` で使わない）、`cards.freq_prevent`',
  demos: ['yobou-soudan', 'zutsuu-11', 'gepant-12', 'gaman-dasanai'],
  ev: ['C:C34', 'C:C35', 'C:C36', 'C:C23', 'C:C37', 'C:C38', 'C:C42', 'C:C12', 'C:C41', 'A:A64', 'CM:24'],
});
item({
  title: `前の${P}日とのくらべ`, tags: ['仮の値'],
  short: `${T.up}日以上の増減で知らせる。どちらの期間も記録が${T.minRecorded}日以上あるときだけ`,
  now: [
    `どちらの期間も${T.minRecorded}日以上の記録があるときだけ、くらべます。`,
    `頭痛の日が${T.up}日以上多いと${t('trend_up')}（${levelOf('trend_up')}）、${T.down}日以上少ないと${t('trend_down')}（${X.goodTitle}）を出します。`,
    '日数の差に加えて、「頭痛の日÷記録した日」の割合も同じ向きに変わっているときだけ、知らせます。記録した日数がちがうだけで「増えた」「減った」と出ないようにするためです。',
    `増えたときの文。${card('trend_up').tips.map(q).join('')}`,
    `減ったときの文。${card('trend_down').tips.map(q).join('')}`,
    `「${tag.caution}」や「${tag.alert}」のカードが出ているときは、減ったときの文を、次の文に替えます。${q(card('trend_down').tipsCaution[0])}`,
    `前の期間の記録が${T.minRecorded}日より少ないときは、まとめの欄に次の文を出します。${q(X.sumPrevNone.replace('{period}', P))}`,
  ],
  why: [
    '日数は、このアプリで決めた目安です。資料にある数字ではありません。',
    `頭痛のパターンの変化は、受診して調べる目安の1つとされています。そのため、増えたときの文に、次の文を入れました。${q(card('trend_up').tips.find(s => /受診/.test(s)))}`,
  ],
  ask: [
    `増えたときは${T.up}日以上、減ったときは${T.down}日以上で知らせます。どちらの期間も、記録が${T.minRecorded}日以上あるときだけです。この数字でよいか。`,
    '頭痛が減っていても、ほかに注意のカードが出ているときは「このまま続けていきましょう」と書きません。この出し分けでよいか。',
  ],
  where: '`trend`、`cards.trend_up`、`cards.trend_down`、`text.sumPrevNone`',
  demos: ['fueta', 'hetta', 'hetta-chuui'],
  ev: ['E:E49'],
});

group('D. 生活のヒント', '非薬物療法にあたる部分です。きっかけは、「知っておく・整える・備える」を中心に書いています。ガイドラインには、「誘因を避ける」という記載と、きびしすぎる制限についての注意の、両方があります。この方向でよいかも、ご確認ください。');
const weatherMed = (A.triggerTips.weather || []).find(s => /頭痛薬/.test(s)), crowdOut = (A.triggerTips.crowd || []).find(s => /外出/.test(s));
const basicTrigger = A.basics.find(b => /きっかけ/.test(b.head));
const basicHard = A.basics.find(b => /つらい/.test(b.head));
/* お酒のヒントに、頭痛薬を飲む日のお酒についての文が入っているか（あとで足したときは、ここで読み取る） */
const alcoholMed = (A.triggerTips.alcohol || []).find(s => /頭痛薬|薬を飲/.test(s));
item({
  title: 'きっかけ（寝不足・ストレスなど）', tags: ['ガイドライン', '仮の値', '要確認'],
  short: `同じきっかけを${TR.minCount}日以上選ぶと表示。${TR.maxCards}つまで`,
  now: [
    `直近${P}日の頭痛のあった日に、同じきっかけを${TR.minCount}日以上選ぶと、そのきっかけのヒントを出します。多い順に${TR.maxCards}つまでです。`,
    `見出しは、数えた結果だけを書く形です。たとえば${q(card('trigger').title.replace('{name}', CONFIG.options.triggers[0].label).replace('{n}', TR.minCount))}。`,
    `毎回、次の一文を出します。${q(card('trigger').fact.replace('{period}', P))}`,
    '頭痛のなかった日に選んだきっかけは、数えていません。',
    'きっかけごとの文は次のとおりです。',
    ...CONFIG.options.triggers.filter(x => A.triggerTips[x.id]).map(x => '**' + x.label + '**　' + A.triggerTips[x.id].join('')),
  ],
  why: [
    'ガイドラインは、一般的なきっかけが、その人のきっかけとは限らないとしています。',
    'きびしすぎる制限は、かえって状況を悪くすることがある、ともしています。',
    '一方で、ガイドラインには「誘因を避けることが重要」という記載もあります。「対処」には「避ける」もふくまれる、ともしています。',
    `よくあるきっかけは、頭痛と関係がなくても、たまたま${TR.minCount}日重なることがあります。そのため、見出しは「原因です」とせず、選んだ日数だけを書いています。`,
    `回数（${TR.minCount}日）と件数（${TR.maxCards}つ）は、このアプリで決めた目安です。`,
  ],
  ask: [
    `「同じきっかけを${TR.minCount}日以上」「${TR.maxCards}つまで」という数字でよいか。出さない設定にもできます（\`trigger.minCount\` を \`0\`）。`,
    ...(basicTrigger ? [`きっかけを避けることについての言い方。「${X.basicTitle}」には、次の文を入れています。${q(basicTrigger.body)}`] : []),
    ...(weatherMed ? [`天気のヒントの${q(weatherMed)}が、使いすぎにつながらない書き方かどうか。`] : []),
    alcoholMed
      ? `お酒のヒントに、頭痛薬を飲む日のお酒についての文を、足してあります。文面をご確認ください。${q(alcoholMed)}添付文書や説明書の原本は、確認できていません。【要確認】`
      : 'お酒のヒントには、頭痛薬を飲む日のお酒についての注意を、入れていません。添付文書や説明書の原本を、確認できていないためです。「頭痛薬を飲む日のお酒については、医師や薬剤師に確認してください。」という一文を足すかどうか、院長か薬剤師の方に決めていただきたいです。【要確認】',
    ...(crowdOut ? [`人混みのヒントの${q(crowdOut)}という言い方。`] : []),
  ],
  where: '`trigger`、`triggerTips`、`cards.trigger`',
  demos: ['kikkake'],
  ev: ['D:D-G01', 'D:D-G08', 'D:D-G09', 'D:D-G10', 'DM:1', 'DM:2', 'DM:3', 'DM:5', 'D:D-P02', 'D:D-P06', 'D:D-G02', 'D:D-G03', 'D:D-G04', 'D:D-P09', 'D:D-P10', 'D:D-P11', 'D:D-P07', 'D:D-G07', 'D:D-P16', 'D:D-P17', 'D:D-P18', 'D:D-P14', 'D:D-P15', 'D:D-P19', 'D:D-P03', 'D:D-P04', 'DM:25'],
});
item({
  title: '生理の前後', tags: ['ガイドライン', '仮の値'],
  short: `始まる${MS.daysBefore}日前から${MS.daysAfterStart + 1}日目。${MS.minCycles}回以上の生理のうち${MS.minHits}回以上で、偶然とは考えにくいときだけ`,
  now: [
    `${nav('settings')}で生理の欄を表示している方だけが対象です。`,
    `直近${MS.lookbackDays}日の、最大3回の生理を見ます。始まる${MS.daysBefore}日前から${MS.daysAfterStart + 1}日目までに頭痛があった回を数えます。`,
    `見た生理が${MS.minCycles}回以上あり、頭痛が重なった回が${MS.minHits}回以上で、かつ、偶然とは考えにくい偏り（確率${pct(MS.alpha)}以下）のときだけ、${t('mens')}を出します。`,
    `生理の始まりは、前の日にしるしがなく、前の始まりから${MS.minCycleDays}日以上あいた日とします。`,
    `始まったばかりで、まだ${MS.daysAfterStart + 1}日目になっていない回は、頭痛が重なったときだけ数えます。`,
    '文は次のとおりです。',
    ...card('mens').tips.map(q),
  ],
  why: [
    '時期（始まる2日前から3日目）と「3回のうち2回以上」は、国際頭痛分類の付録の定義にある数字です。',
    `ガイドラインは、生理との関係を確かめるには、3回の生理をふくむ記録が必要としています。このアプリは、生理の記録が${MS.minCycles}回分で、${MS.minHits}回とも頭痛が重なったときにも表示します。`,
    `${MS.minCycles}回分で出すのは、このアプリで決めた目安です。`,
    'このカードは、病名を決めるものではありません。定義には「片頭痛の発作であること」などの条件もありますが、このアプリでは見ていません。',
    '頭痛の日が多い方は、偶然でもこの条件に当てはまりやすい、という計算による見積もりがあります。そのため、偏りの確率の条件を足しました。これは、このアプリでの決めごとです。',
    `${MS.minCycleDays}日の決まりは、途中の出血を別の回に数えないためです。研究での扱いを参考にしました。`,
  ],
  ask: [
    `すべての頭痛の日を数えています。片頭痛らしい日だけにするかどうか。${/片頭痛/.test(card('mens').tips.join('')) ? '文面には、「片頭痛」という言葉が入っています。' : ''}`,
    '低用量ピルを使っている方の出血も、いまは生理として数えます。区別はできません。このままでよいか。',
    `生理の記録が${MS.minCycles}回分でも表示してよいか。ガイドラインの定義に合わせて、3回分そろってからにする方法もあります（\`mens.minCycles\` を \`3\`）。`,
    `次の文の言い方。${q(card('mens').tips[card('mens').tips.length - 1])}`,
    'アドバイスは、開くたびに計算し直します。何度も見ているうちに、偶然に当てはまって表示されることがあります。この表示を出すかどうか。出さない設定にもできます（`mens.alpha` を `0`）。',
  ],
  where: '`mens`、`cards.mens`',
  demos: ['seiri'],
  ev: ['E:E28', 'E:E29', 'E:E30', 'E:E31', 'E:E32', 'E:E34', 'E:E35', 'E:E36', 'E:E37', 'E:E38', 'E:E39', 'E:E40', 'E:E41', 'E:E42', 'E:E43', 'D:D-P08', 'D:D-G29', 'EM:14', 'EM:16'],
});
item({
  title: '土日に多い頭痛', tags: ['仮の値'],
  short: `直近${W.lookbackDays}日。土日の割合が平日の${W.ratio}倍以上で、偶然とは考えにくいときだけ`,
  now: [
    `直近${W.lookbackDays}日で、土日の頭痛の割合が平日の${W.ratio}倍以上のとき、${t('weekend')}を出します。`,
    `条件。土日の記録${W.minWeekendRecorded}日以上、平日の記録${W.minWeekdayRecorded}日以上、土日の頭痛${W.minWeekendHeadache}日以上、偶然とは考えにくい偏り（確率${pct(W.alpha)}以下）。`,
    '文は次のとおりです。',
    ...card('weekend').tips.map(q),
  ],
  why: [
    '数字は、すべてこのアプリで決めた目安です。',
    '土日に頭痛が多いかどうかは、研究によって結果がちがいます。そのため、偏りがはっきりしているときだけ出します。',
    '文面は、起きる時刻、カフェイン、忙しさから解放されたあと、についての報告を参考にしました。',
  ],
  ask: [
    '祝日や、土日が休みでない方は考えていません。この表示を出すかどうか。出さない設定にもできます（`weekend.alpha` を `0`）。',
    '生理の前後と同じく、何度も見ているうちに、偶然に当てはまって表示されることがあります。それでも、この表示を出してよいか。',
  ],
  where: '`weekend`、`cards.weekend`',
  demos: ['donichi'],
  ev: ['E:E57', 'E:E60', 'E:E61', 'E:E62', 'E:E63', 'E:E55', 'E:E56', 'E:E54'],
});
const moChance = MO.alpha != null && MO.baseRate != null;
/* 新しく始まった頭痛が n 日のとき、午前からが何日以上でカードが出るか（設定の3つの条件を、そのまま当てはめる） */
const moNeed = n => { for (let m = 1; m <= n; m++) if (m >= MO.minDays && m / n >= MO.ratio && (!moChance || H.binomTail(m, n, MO.baseRate) <= MO.alpha)) return m; return null; };
const moParts = [MO.minDays, 8, 10].filter((n, i, a) => n >= 1 && a.indexOf(n) === i && moNeed(n)).map(n => `${n}日のときは${moNeed(n) === n ? n + '日すべて' : moNeed(n) + '日以上'}`);
const moReview = ((allCards.find(c => c.id === 'morning') || {}).facts || [])[0] || '';
item({
  title: '朝（午前）から始まる頭痛', tags: ['仮の値'],
  short: `直近${MO.lookbackDays}日。新しく始まった頭痛のうち、午前からが${MO.minDays}日以上で${pct(MO.ratio)}以上${moChance ? '。偶然とは考えにくいときだけ' : ''}`,
  now: [
    `直近${MO.lookbackDays}日の「新しく始まった頭痛の日」を数えます。前の日の夜に痛みの記録がある日は、続きとみて数えません。`,
    `そのうち午前から痛みがあった日が${MO.minDays}日以上あり、${pct(MO.ratio)}以上${moChance ? `で、かつ、偶然とは考えにくい偏り（確率${pct(MO.alpha)}以下）` : ''}のとき、${t('morning')}を出します。`,
    ...(moChance ? [
      `偶然かどうかは、「頭痛が午前から始まる割合は、もともと${pct(MO.baseRate)}くらい」とみて計算します。寝ているあいだに始まった頭痛も、午前に入るためです。`,
      `もともと${pct(MO.baseRate)}のときに、これ以上午前にかたよることが、偶然で起こる確率を計算します（統計の計算です）。その確率が${pct(MO.alpha)}以下のときだけ、出します。`,
    ] : []),
    ...(moParts.length ? [`たとえば、新しく始まった頭痛が${moParts.join('、')}が午前からだと、出ます。`] : []),
    ...(moReview ? [`確認用の表示では、次の例を出します。${q(moReview)}`] : []),
    '文は次のとおりです。',
    ...card('morning').tips.map(q),
  ],
  why: [
    '数字と、偶然かどうかの見方は、このアプリで決めた目安です。ガイドラインにはありません。',
    '朝の頭痛は、特定の病気だけに見られるものではない、とされています。そのため、睡眠・いびき・お酒・カフェインを広く挙げました。',
    '「薬の使いすぎが、朝の頭痛の原因になる」という根拠は見つかりませんでした。そのため、そうは書いていません。',
    `眠っているあいだに起こり、目が覚める頭痛では、ほかの病気がないか調べることが大切とされています。そのため、次の文を入れました。${q(card('morning').tips.find(s => /目が覚め/.test(s)))}`,
  ],
  ask: [
    '「午前」の枠では、起きたときから痛いのか、午前中に始まったのか、区別できません。この表示を出すかどうか。出さない設定にもできます（`morning.minDays` を `0`）。',
    ...(moChance ? [`「もともと${pct(MO.baseRate)}くらい」という見方でよいか。この見方と、確率${pct(MO.alpha)}という数字は、ガイドラインにはありません。このアプリで決めたものです。`] : []),
  ],
  where: '`morning`、`cards.morning`',
  demos: ['asa'],
  ev: ['E:E44', 'E:E45', 'E:E46', 'E:E47', 'E:E48', 'E:E50', 'E:E51', 'E:E52', 'E:E53', 'E:E54', 'E:E55', 'EM:13', 'EM:29', 'DM:18'],
});
item({
  title: '頭痛が起きたときの過ごし方', tags: ['ガイドライン', '仮の値'],
  short: '症状と痛み方で、「休む」と「ほぐす」を出し分ける。この2枚には病名を出さない',
  now: [
    `**休む**　見出しは${t('attack_migraine_like')}です。吐き気・光・音・前兆のどれかがある日、またはズキズキして「${painLabel(AT.throbMinPain)}」以上の日が、${AT.minDays}日以上。`,
    ...card('attack_migraine_like').tips.map(q),
    `**ほぐす**　見出しは${t('attack_tension_like')}です。締めつけられる・重い痛みで、上の症状がなく、痛みが「${painLabel(AT.tightMaxPain)}」までの日が、${AT.minDays}日以上。`,
    ...card('attack_tension_like').tips.map(q),
    'この2枚のカードには、「片頭痛」「緊張型頭痛」という病名を出していません。',
    '「片頭痛」という言葉は、薬の日数の表の説明、「' + A.medNew.title + '」の見出し、生理のカードの文には出ます。「緊張型頭痛」という言葉は、画面のどこにも出ません。',
  ],
  why: [
    '「静かな暗い場所で休む」「冷やす」「入浴を控える」は、ガイドラインにある片頭痛の発作中の対処法です。',
    '頭痛体操は、ガイドラインで弱い推奨とされています。',
    '温めることは、広く行われているが、効果の根拠は十分でないとされています。そのため「楽になる方もいます」という弱い書き方にしました。',
    `片頭痛と緊張型頭痛は、症状だけでは区別できないことも多いとされています。そのため、次の文を足しました。${q(card('attack_tension_like').tips.find(s => /動くと/.test(s)))}`,
    '緊張型頭痛でも、光か音のどちらか一方は、つらく感じることがあるとされています。このアプリでは、光か音の記録が1つでもあれば、「休む」の側に数えています。',
  ],
  ask: [
    '「温める」を入れるかどうか。',
    '頭痛体操のやり方を、院内の資料で案内するかどうか。アプリには、やり方を書いていません。',
    '日本頭痛学会の頭痛体操の資料には、「片頭痛の発作中や、激しい頭痛のときは行わない」という注意があるとされています。検索の要約だけで、原文は確認できていません。【要確認】',
    '「ほぐす」のカードには、薬についての文がありません。足すかどうか。',
    'この2枚を出すかどうか。出さない設定にもできます（`attack.minDays` を `0`）。',
  ],
  where: '`attack`、`cards.attack_migraine_like`、`cards.attack_tension_like`',
  demos: ['yobou-soudan', 'shimetsuke'],
  ev: ['D:D-G16', 'E:E26', 'E:E27', 'E:E04', 'E:E05', 'E:E06', 'E:E08', 'E:E10', 'E:E11', 'E:E15', 'E:E16', 'E:E19', 'E:E21', 'E:E22'],
});
item({
  title: `「${X.basicTitle}」の文面`, tags: ['ガイドライン', '論文'],
  short: `いつも出す${A.basics.length}項目`,
  now: ['記録に関係なく、いつも表示します。', ...A.basics.map(b => '**' + b.head + '**　' + b.body)],
  why: [
    '睡眠・食事・水分・カフェイン・運動・力を抜く練習について、ガイドラインと論文を調べました。',
    'どれも、効果を約束する書き方にはしていません。',
    '有酸素運動で片頭痛の日が減ったという報告はありますが、差は小さいとされています。そのため、効果は書かず、「続けてみましょう」としています。',
    '持病のある方のために、「主治医の指示を優先」「始める前に主治医に相談」という文を入れています。',
  ],
  ask: [
    `${A.basics.length}項目の文面は、このままでよいか。直したい文があれば、お知らせください。`,
    ...(basicHard ? [`「${basicHard.head}」の文の強さ。項目{{つらい頭痛の日に}}、項目{{使い方の基本}}と同じ点です。`] : []),
    'カフェインの量の数字を入れるかどうか。ガイドラインには「200 mg/日以上の連用には注意」とあります。何杯にあたるかは、原本で確認できていないため、数字は入れていません。',
    '運動のところに、「運動で急に強い頭痛が出たときは受診」という注意を足すかどうか。ガイドラインは、運動で起こる頭痛がはじめて出たときは、ほかの病気を除く必要があるとしています。',
  ],
  where: '`basics`',
  demos: [],
  ev: ['D:D-G02', 'D:D-P09', 'D:D-P10', 'D:D-G04', 'D:D-P20', 'D:D-G15', 'D:D-P12', 'D:D-P13', 'D:D-G13', 'D:D-G20', 'D:D-P21', 'D:D-P22', 'D:D-G19', 'D:D-G21', 'D:D-G23', 'D:D-P24', 'D:D-G17', 'D:D-G18', 'D:D-P29', 'E:E01', 'E:E02', 'E:E03', 'DM:14'],
});
item({
  title: 'あえて画面に入れていないもの', tags: ['院長の判断'],
  short: `サプリメント、体重、薬の量の上限、${ditDrive ? '運転をひかえる時間の数字' : '眠気と運転の注意'}${alcoholMed ? '' : '、薬とお酒の注意'}など`,
  now: [
    '次の内容は、調べたうえで、初期値では入れていません。入れるかどうかは、院長のご判断でお願いします。',
    '**サプリメント**（マグネシウム、ビタミンB2など）　すすめる文を入れていません。',
    '**体重**　減量についての文を入れていません。',
    '**スマホや画面を見る時間**　きっかけの項目にも、ヒントにも入れていません。',
    '**薬ごとの、1日に飲める量や回数**　電子添文の原本を確認できていないためです。',
    ditDrive ? '**ラスミジタンを飲んだあと、運転をひかえる時間の数字**　電子添文の原本を確認できていないためです。眠気・めまいと運転についての文は、入れています（項目{{レイボー}}）。' : '**ラスミジタンの眠気・めまいと、車の運転の注意**　電子添文の原本を確認できていないためです。',
    ...(alcoholMed ? [] : ['**頭痛薬を飲む日の、お酒についての注意**　添付文書や説明書の原本を確認できていないためです。足すかどうかは、項目{{きっかけ（寝不足}}に書きました。']),
    '**すぐに受診したほうがよい症状の、くわしい一覧**　画面の上の赤い注意に、主なものだけを出しています。',
    '**薬の使いすぎによる頭痛の経験がある方への、きびしめの目安**',
    '**子ども・妊娠中の方・高齢の方むけの、別の目安**',
    '**頭痛体操のやり方**',
    '**片頭痛か緊張型頭痛か、という病名の表示**',
    `**記録はできるが、アドバイスの条件に使っていないもの**　${unusedRecords.join('、')}。たとえば、めまいの記録が多くても、それについてのカードは出ません。`,
  ],
  why: [
    'ご依頼の中心は、ふだんの生活の工夫と、頭痛薬の使い方でした。',
    '原本で確かめられない数字と、個別の判断が必要な内容は、入れないほうが安全だと考えました。',
  ],
  ask: ['入れたいものがあれば、お知らせください。'],
  where: '文を足す場所は、内容によって変わります',
  demos: [],
  ev: ['D:D-G26', 'D:D-G27', 'D:D-G12', 'D:D-P26', 'D:D-P27', 'D:D-W01', 'B:G-10', 'BM:13', 'B:W-04', 'BM:12', 'DM:25', 'FM:1', 'A:A66', 'A:A45', 'A:A47', 'A:A71', 'AM:23', 'E:E65', 'E:E66'],
});

/* 照合で裏づけが取れなかった文の数（分野ごと）と、資料で確認できていない覚え書きの数 */
const unsBy = {}; let unsTotal = 0;
Object.keys(TOPICS).forEach(k => { const n = VER[k] ? VER[k].verdicts.filter(v => v.verdict === 'unsupported').length : 0; unsBy[k] = n; unsTotal += n; });
const bgTotal = Object.keys(TOPICS).reduce((a, k) => a + (RES[k] ? RES[k].claims.filter(c => c.source_type === 'background_unverified').length : 0), 0);
const navIds = Object.keys(CONFIG.text.nav);
/* 断り書きと受診の注意（noticesHtml）を下に出している画面を、ページの作りから調べる */
const viewHas = fn => { const m = html.match(new RegExp('\\nfunction ' + fn + '\\([^)]*\\) \\{[\\s\\S]*?\\n\\}')); return !!m && /noticesHtml\(\)/.test(m[0]); };
const noticeViews = [['record', 'viewRecord'], ['month', 'viewMonth'], ['doctor', 'viewDoctor'], ['settings', 'viewSettings']].filter(x => viewHas(x[1])).map(x => nav(x[0]));
const noticePlace = noticeViews.length ? noticeViews.join('') + 'の画面の下' : 'ほかの画面の下';
/* 商品名が出る場所：全員に出る説明（medNew）の中か、表の説明（tableNote）の中か、見本の題か */
const brandInNew = A.medNew.items.filter(s => /商品名：/.test(s));
const brandInTable = A.medClasses.filter(c => /商品名：/.test(c.tableNote || ''));
const brandDemos = EX.list.filter(e => /商品名：/.test(e.title));
const brandDemoNotes = EX.list.filter(e => /商品名：/.test(e.note || '') && !/商品名：/.test(e.title));
/* 確認用の表示（すべてのカード）の例に出る、薬の名前 */
const reviewNames = A.medClasses.map(c => (c.keywords || [])[0]).filter((n, i, a) => n && a.indexOf(n) === i && JSON.stringify(allCards).indexOf(n + '：') >= 0);
/* 商品名の文のすぐあとに、ゲパントの長所の文が続いているか */
const gepMeritAt = A.medNew.items.findIndex(s => /起こしにくいと考えられています/.test(s));
const gepMerit = gepMeritAt > 0 && /商品名：/.test(A.medNew.items[gepMeritAt - 1]) ? A.medNew.items[gepMeritAt] : '';

group('E. 表示の全体', '');
item({
  title: '記録が少ないとき、頭痛がないとき', tags: ['仮の値'],
  short: `記録が${A.minRecordedDays}日より少ないと${t('few_records')}`,
  now: [
    `直近${P}日の記録が${A.minRecordedDays}日より少ないとき、${t('few_records')}を出します。印は「${levelOf('few_records')}」です。ほかのアドバイスも、記録の範囲で出します。`,
    `痛みを記録した日が${A.minRecordedDays}日以上あり、頭痛・頭痛薬・生活への支障・前兆の記録がどれもないとき、「${X.goodTitle}」に${t('no_headache')}を出します。`,
    '記録のない日は、頭痛がなかった日とはみなしません。数えない日として扱います。',
    `記録が少ないときの文。${card('few_records').tips.map(q).join('')}`,
    `頭痛の記録がないときの文。${card('no_headache').tips.map(q).join('')}`,
    `まだ1日も記録がないときは、最初の文を次の文に替えます。${q(X.introEmpty)}`,
  ],
  why: [
    '日数は、このアプリで決めた目安です。',
    'ガイドラインは、頭痛の日数や薬の日数は、本人が正確に覚えていないことが多いとしています。',
  ],
  ask: [`「記録が${A.minRecordedDays}日より少ないとき」という日数でよいか。`, '頭痛の記録がないときの文は、このままでよいか。'],
  where: '`minRecordedDays`、`cards.few_records`、`cards.no_headache`、`text.introEmpty`',
  demos: ['kiroku-sukunai', 'zutsuu-nashi'],
  ev: ['E:E01', 'E:E02', 'E:E03', 'A:A38'],
});
item({
  title: '薬の記録だけで、痛みの強さが入っていない日', tags: ['仮の値'],
  short: `${PM.minDays}日以上あると、あとから記録できることを案内`,
  now: [
    `直近${P}日に、頭痛薬の記録があるのに、痛みの強さが1つも入っていない日が${PM.minDays}日以上あると、${t('pain_missing')}を出します。印は「${levelOf('pain_missing')}」です。`,
    ...card('pain_missing').tips.map(q),
    'その日は、薬を飲んだ日には数えます。頭痛の日には数えません。',
  ],
  why: [
    '頭痛の日数が、実際より少なく出るのを防ぐためです。',
    '数え方は、このアプリでの決めごとです。',
  ],
  ask: [
    'この案内を出すかどうか。`0` にすると出ません。',
    '痛みの強さが入っていない日を、頭痛の日に数えるほうがよいか。数えるようにするには、計算の作り直しが必要です。',
  ],
  where: '`painMissing.minDays`、`cards.pain_missing`',
  demos: ['kusuri-dake'],
  ev: [],
});
item({
  title: '記録のしかたの案内', tags: ['院長の判断'],
  short: '予防の薬は書かない。ほかの痛みで飲む薬は「医師に伝える」',
  now: [
    `予防の薬。${q(CONFIG.notices.preventiveMedNote)}`,
    `ほかの痛みで飲む薬。${q(mb(/ほかの痛み/).body)}`,
    `アドバイス画面の「${X.sumMed}」は、直近${P}日のうち、${kam.label}・${ant.label}・${prv.label}だけの日を数えません。`,
    `${nav('month')}と${nav('doctor')}の「${CONFIG.text.statMedDays}」は、暦の月ごとに、薬の記録があるすべての日を数えます。そのため、数字がちがうことがあります。`,
  ],
  why: ['頭痛以外の痛みで飲む痛み止めも、薬の使いすぎによる頭痛に関係するとされています。記録に入れるかどうかは、決めていません。'],
  ask: [
    '生理痛や腰痛で飲んだ痛み止めも、記録してもらうかどうか。',
    ...(aboutCount.length
      ? [`画面によって薬の日数の数え方がちがうことは、「${X.aboutTitle}」に書いています。${aboutCount.map(q).join('')}この書き方でよいか。`]
      : ['画面によって薬の日数の数え方がちがうことを、どこかに書くかどうか。']),
  ],
  where: '`CONFIG.notices.preventiveMedNote`、`medBasics`、`about`',
  demos: [],
  ev: ['A:A39', 'A:A24', 'A:A25', 'A:A30', 'A:A35', 'A:A46'],
});
item({
  title: 'カードの並び順と、共通の説明の見せ方', tags: ['院長の判断'],
  decided: ['薬と受診が上、生活のヒントが下、という並びでよい、とのご判断です。わかりやすい、とのことでした。「見当たりません」の言い方などの確認が、残っています。'],
  short: `「${tag.alert}」「${tag.caution}」「${tag.info}」の順。共通の説明は、いつも下に全文を出す`,
  now: [
    `画面の順は、まとめ、「${X.priorityTitle}」、薬の日数の表、「${X.patternTitle}」、共通の説明です。`,
    `「${X.priorityTitle}」のカードは、「${tag.alert}」「${tag.caution}」「${tag.info}」の順に並べます。そのあとに「${X.goodTitle}」を出します。`,
    `共通の説明の前に、次の文を出します。${q(X.generalLead)}`,
    `共通の説明は、「${X.medTitle}」${A.medBasics.length}項目、「${A.medNew.title}」${A.medNew.items.length}項目、「${X.basicTitle}」${A.basics.length}項目です。いつも全文を出しています。`,
    `「${X.patternTitle}」のカード（きっかけ、生理、土日、朝、頭痛が起きたときの過ごし方）の印は、どれも「${tag.info}」です。`,
    `並び順は、見本の「${EX.find('tsuyoi-tsuzuku').title.replace(/：.*/, '')}」（「${tag.alert}」「${tag.info}」の順）と、「${EX.find('gaman').title.replace(/：.*/, '')}」（「${tag.caution}」「${tag.info}」の順）で見られます。`,
    '当てはまるカードは、すべて出します。数の上限はありません（きっかけのヒントだけ、上限があります）。',
    `「${X.priorityTitle}」に当てはまるカードがないときは、次の文を出します。${q(X.priorityNone)}見本の \`ochitsuite-iru\` で見られます。`,
    `たとえば、頭痛が月${F.frequentDays - 1}日、${tri.label}が月${tri.cautionDays - 1}日で、支障の記録がないときにも、この文が出ます。`,
    `「${X.patternTitle}」に当てはまるカードがないときは、次の文を出します。${q(X.patternNone)}`,
  ],
  why: [
    '大事なカードが、下にうもれないようにするためです。',
    '共通の説明は長いので、自分の記録についての表示を先に置きました。',
  ],
  ask: [
    `並び順（薬と受診が上、生活のヒントが下）は、お返事をいただきました（${DECIDED}）。このままです。共通の説明も、「${X.medTitle}」と「${A.medNew.title}」が先で、「${X.basicTitle}」があとです。`,
    'カードごとの印（医師に相談／注意／ヒント）は、[`README.md`](README.md) の「アドバイスを出す基準」の表にあります。変えたいものがあれば、お知らせください。変えるには、作り直しが必要です。',
    '「見当たりません」という言い方でよいか。心配はいらない、という意味に読まれないか。項目{{医療機器プログラム}}にも関わります。',
    '共通の説明を、たたんでおく（押すと開く）形にするかどうか。画面が長いためです。たたむ形にするには、作り直しが必要です。',
    'カードの数に、上限を付けるかどうか。',
  ],
  where: '並び順は、画面の作りで決まっています。文は `text.priorityTitle`、`text.priorityNone`、`text.patternNone`、`text.generalLead` など',
  demos: ['moh-tsuzuku', 'ochitsuite-iru', 'tsuyoi-tsuzuku', 'gaman'],
  ev: [],
});
item({
  title: `断り書きと、「${X.aboutTitle}」`, tags: ['院長の判断'],
  short: '画面の上に「診断や、治療の指示ではありません」と、すぐ受診する場合の赤い注意を表示',
  now: [
    `アドバイス画面のいちばん上。${q(X.introNote)}`,
    `そのすぐ下の、赤い注意。${q(X.topNotice)}`,
    `${noticePlace}に出る断り書き。${q(CONFIG.notices.disclaimer)}アドバイス画面のいちばん下と、印刷する記録表のいちばん下にも出ます。`,
    'この断り書きは、もとのアプリの文から変えています。印刷する記録表にはアドバイスが入りませんが、同じ文が出ます。',
    `${noticePlace}に出る、受診の注意。${q(CONFIG.notices.emergency)}${X.topNotice ? 'アドバイス画面では、上の赤い注意と内容が重なるので、下には出していません。' : 'アドバイス画面のいちばん下にも出ます。'}`,
    `アドバイス画面の下のほうの「${X.aboutTitle}」。`,
    ...A.about.map(q),
    `計算ができなかったときは、次の文を出します。${q(X.errorNote)}`,
  ],
  why: [
    'ガイドラインは、突然の頭痛、頭痛のパターンの変化、発熱や神経の症状をともなう頭痛などを、ほかの病気を調べる目安として挙げています。そのため、記録にもとづく表示より上に、赤い注意を置きました。',
    'ガイドライン自身が、診療の決定は主治医が個別に行うもの、と書いています。',
    '記録をどこにも送っていないことも、書いています。頭痛の記録アプリには、利用者の情報を広告に使うと書いているものがある、という海外の調査があります。',
    '「診断ではありません」と書くだけで、制度の上の扱いが決まるわけではありません。項目{{医療機器プログラム}}を見てください。',
  ],
  ask: [
    '断り書きの文面は、このままでよいか。',
    '赤い注意に挙げる症状は、いまのものでよいか。足したい症状があれば、お知らせください。文が長すぎないかも、ご確認ください。',
    'アドバイス画面の赤い注意と、ほかの画面の受診の注意は、別々の文です。言い方をそろえるかどうか。',
    '印刷する記録表の断り書きも、この文でよいか。もとの文に戻すこともできます（その場合は、印刷用に別の文を用意する作りに直します）。',
    'クリニックの問い合わせ先を、ここに載せるかどうか。',
    '内容を確認した日を、ここに書くかどうか。',
  ],
  where: '`text.introNote`、`text.topNotice`、`about`、`CONFIG.notices.disclaimer`、`CONFIG.notices.emergency`、`text.errorNote`',
  demos: [],
  ev: ['FM:1', 'CM:3', 'FM:2', 'FM:24', 'F:G01', 'F:G02'],
});
item({
  title: '対象を分けていないこと', tags: ['院長の判断'],
  short: '子ども、妊娠中、予防治療中の方にも同じ表示',
  now: [
    '次の方にも、同じアドバイスが出ます。',
    '子ども。妊娠中・授乳中の方。高齢の方。すでに予防の治療を受けている方。医師から個別の指示を受けている方。',
    '文面には、「医師の指示を優先してください」という文を、何か所か入れています。',
    `妊娠中・授乳中の方への文は、2か所に入れています。「${X.medTitle}」の${q(mb(/妊娠/).body)}と、薬の記録がない日のカード（項目{{つらい頭痛の日に}}）の${q(card('untreated').tips.find(s => /妊娠/.test(s)))}です。`,
  ],
  why: [
    'このアプリは、年齢や治療の内容を聞いていないためです。',
    '妊娠中は、使える薬や時期に決まりがあると、ガイドラインにあります。',
    'ガイドラインの子どもの章には、子どもむけの別の日数の基準は、書かれていません。',
  ],
  ask: ['使ってもらう方を限るかどうか。たとえば、配るときに口頭で伝える方法があります。'],
  where: '―',
  demos: [],
  ev: ['CM:5', 'CM:6', 'CM:31', 'AM:23'],
});
item({
  title: 'もとの頭痛ダイアリーと、同じ記録を使うこと', tags: ['院長の判断', '要確認'],
  short: '同じブラウザで開くと、もとのアプリと同じ記録を読み書きする',
  now: [
    `この写し（${CONFIG.app.title}）と、もとの「頭痛ダイアリー」は、同じ保存場所を使います。同じスマホの同じブラウザで開くと、同じ記録が出ます。`,
    `${nav('settings')}の画面に、次の説明を出しています。${q(CONFIG.text.storageWhere)}`,
    `記録をすべて消すところには、次の説明を出しています。${q(CONFIG.text.dangerDesc)}`,
    'どちらかで記録を消すと、もう一方でも消えます。',
    'この写しは、ほかのタブや、もとのアプリで記録が変わったとき、最新の記録を読み直します。',
    'もとのアプリには、この仕組みがありません。2つを同じブラウザで同時に開いたまま、もとのアプリで記録すると、そのあいだにこの写しで付けた記録が消えることがあります。',
    ...(rootCaution ? [`ホーム画面のアイコンから使っている方のために、使い方の注意に、次の文を入れています。${q(rootCaution)}`] : []),
  ],
  why: [
    'いまのアプリを残したまま、同じ記録でアドバイスを試せるようにするためです。',
    '記録を2つに分けると、どちらに書いたか、わからなくなるおそれがあります。',
    'ホーム画面のアイコンごとに記録が別になる動きは、実際のiPhoneでは確かめていません。【要確認】',
  ],
  ask: [
    '同じ記録を使う形でよいか。分ける場合は、保存場所の名前（`app.storageKey`）を変えます。変えると、いまの記録は、この写しでは見えなくなります。',
    '2つを同時に開いたままにしない、という使い方を、患者さんに案内するかどうか。もとのアプリを変えない約束のため、もとのアプリの側は直していません。',
    '正式に入れ替えるときの手順は、`README.md` の「もとのアプリと入れ替えるとき」を見てください。',
  ],
  where: '`CONFIG.app.storageKey`、`CONFIG.text.storageWhere`、`CONFIG.text.dangerDesc`、`CONFIG.text.help.cautions`',
  demos: [],
  ev: [],
});
item({
  title: `下のタブが${navIds.length}つになったこと`, tags: ['院長の判断'],
  short: `${navIds.map(nav).join('')}の${navIds.length}つ`,
  now: [
    `下のタブは、${navIds.map(nav).join('')}の${navIds.length}つです。もとのアプリは、${nav('advice')}のない4つでした。`,
    '文字が入りきるよう、画面がせまいときは、長い名前を2行に折り返します。',
  ],
  why: ['アドバイスの画面を足したためです。'],
  ask: [
    `タブは${navIds.length}つ、名前はこのままでよいか。`,
    `${nav('settings')}を画面の上に移して、4つにもどす方法もあります。その場合は、作り直しが必要です。`,
  ],
  where: '`CONFIG.text.nav`（名前の中の `|` は、画面がせまいときに折り返す位置です。画面には出ません）',
  demos: [],
  ev: [],
});

group('F. 制度の面', 'この章は、法律の判断ではありません。論点の整理です。行政の通知やガイドラインの原文は、読めていません。原文で確かめられなかった内容は、根拠としては書かず、「原文で確かめていただきたい点」として書いています。');
item({
  title: '医療機器プログラムにあたるかどうか', tags: ['院長の判断', '要確認'], top: true,
  short: '記録に応じて文を出し分ける機能の扱いは、こちらでは決められない。原文の確認と、窓口への相談が必要',
  now: [
    'この写しでは、次のようにしています。',
    '出し分けの条件は、ガイドラインにある日数、このアプリで決めた目安の日数（一覧で【仮の値】の印が付いた項目）、日数の数え上げ、かんたんな割合の計算です。',
    '独自の点数や、病気になる確率は出しません。',
    '生理・土日・朝の表示では、偶然かどうかを確かめるための確率の計算を使っています。その数字は、画面に出しません。',
    '「あなたは〇〇です」「〇〇の可能性があります」という書き方は、していません。カードは、数えた結果、一般的な説明、受診のすすめを中心にしています。',
    `ただし、記録の傾向をまとめた言い方の見出しがあります。${Object.keys(A.cards).filter(id => /ようです/.test(A.cards[id].title || '')).map(id => t(id)).join('')}`,
    `頭痛の日が減ったときの文${q(card('trend_down').tips[0])}と、当てはまるカードがないときの文${q(X.priorityNone)}もあります。`,
    '薬の量や回数を、個別に指示する文は入れていません。',
    'もとの頭痛ダイアリー（記録だけ）は、別のアプリとして残しています。',
  ],
  why: [
    '医療機器にあたるかどうかは、実務では、製品の表示、広告での言い方、説明の資料と、使う目的をもとに判断される、とされています。',
    '診断・治療・予防を目的とするソフトウェアは、クラスII以上に分類される場合に、医療機器として規制される、とされています。',
    '患者さんが入力した数字が、診療ガイドラインの基準の内か外かでメッセージを返し、外のときに受診の相談をすすめるアプリが、医療機器としての承認をめざして治験を行った例があります（糖尿病のアプリ）。このアプリの出し分けと、形が似ています。',
    '判断は、苦情や問い合わせをきっかけに始まり、自治体が表示や広告を見て、厚生労働省に照会して結論を出していた、という報告があります。',
    'ここまでは、論文で確認した内容です。厚生労働省の「プログラムの医療機器該当性に関するガイドライン」の原文は、読めていません。【要確認】',
  ],
  topAsk: '患者さんに案内する前に、原文を確認し、行政の窓口に相談するかどうか。',
  topMore: () => [
    `全員に出る説明に、薬の商品名と、ゲパントやラスミジタンの長所の文が並んでいます。広告の決まりにふれないか、保健所での確認が必要です（項目${noOfTitle('医療広告')}）。`,
    '相談に日数がかかるかもしれません。早めにご判断ください。',
  ],
  ask: [
    '記録に応じて文を出し分けることを、行政がどう扱うかは、確かめられませんでした。こちらでは決められない点です。',
    '厚生労働省の「プログラムの医療機器該当性に関するガイドライン」を、原文でご確認ください。',
    '患者さんに案内する前に、行政の窓口に相談するかどうか。下書き版を公開用のアドレスに置く前に相談するかどうかも、お知らせください。窓口の名前と受付の方法も、原文では確認できていません。',
    '上の「〜ようです」の見出しと文を、数えた結果だけの言い方に変えるかどうか。',
    '紹介するときの言い方。ホームページ、院内の掲示、LINE、口頭での説明でも、「診断できる」「使いすぎを防げる」といった言い方をさけ、アプリの中の言い方とそろえる必要があると考えます。',
  ],
  where: '―',
  demos: [],
  ev: ['F:A02', 'FM:21', 'FM:19', 'FM:20', 'F:A17', 'F:G01', 'F:G02'],
});
item({
  title: '医療広告と、薬の商品名', tags: ['院長の判断', '要確認'],
  short: `アドバイス画面の商品名は${brandNames.length}つ。説明文は「一般名（商品名：〇〇）」の形、表の行は「ゲパント（ナルティーク、アクイプタ）」の形。予約への導線はなし`,
  now: [
    `アドバイス画面には、予約や受診をさそうリンクを置いていません。${usesTouin ? '' : '「当院」という言葉も使っていません。'}`,
    `アドバイス画面に出る薬の商品名は、${brandNames.join('、')}の${brandNames.length}つです。説明文では、「一般名（商品名：〇〇）」の形で書いています。`,
    `薬の日数の表の行の名前にも、商品名を添えています。「${gep.label}」「${dit.label}」です。ゲパントの行は、${DECIDED}の院長のご指示によるものです。ラスミジタンの行は、同じ形にそろえる案を、ご承知いただいたものです。この行は、その薬の記録がある方にだけ出ます。`,
    `合わせた日数の説明の文にも、商品名が入っています。${q(X.mohMultiNote)}合わせた日数が出ていて、ゲパントかラスミジタンのどちらかの記録がある方に出ます。記録していないほうの薬の商品名も、いっしょに出ます。`,
    ...(brandInNew.length ? [`「一般名（商品名：〇〇）」の形の説明文が出るのは、「${A.medNew.title}」の中です。記録に関係なく、全員に出ます。商品名が出る場所は、この説明と、上の2つ（表の行の名前、合わせた日数の説明の文）の、合わせて3つです。`] : []),
    ...brandInNew.map(q),
    `薬の日数の表と、カードの「${X.factLabel}」には、患者さんが記録した名前を、そのまま出します。商品名のこともあります。`,
    `見本の例の題と説明にも、薬の名前が入っています${brandDemos.length ? '（「商品名：〇〇」の形は、' + brandDemos.map(e => '`' + e.id + '`').join('、') + ' の題' + (brandDemoNotes.length ? '、' + brandDemoNotes.map(e => '`' + e.id + '`').join('、') + ' の説明' : '') + '）' : ''}。${reviewNames.length ? '確認用の表示（すべてのカード）の例には、' + reviewNames.map(n => '「' + n + '」').join('') + 'が出ます。どちらも、' : ''}見本の画面だけに出ます。`,
    `記録の画面の「よく使う薬」のボタンには、もとのアプリと同じ名前があります（${CONFIG.options.presetMeds.join('、')}）。`,
    'クリニックの問い合わせ先は、載せていません。',
  ],
  why: [
    '医療機関のウェブサイトは、2018年から、広告の決まりの対象になった、とされています。',
    'うそや大げさな広告は、禁じられています。ほかとくらべて良いと見せる広告も、決まりに反するものとして扱われている、とされています。',
    'このアプリでは、効果を約束する書き方をしていません。',
    '特定の処方薬を、一般の方に直接宣伝する広告は禁じられている、とされています。病気についての一般的な説明は、禁じられていません。',
    '薬の商品名は、記録した薬がどの種類にあたるかを、患者さんがわかるように出しています。すすめる目的ではありません。',
    'ガイドラインの薬の表には、保険適用外の印が付いている薬があります。アプリでは、どの薬がどの病気に使えるかは、書いていません。',
    'ここまでは、論文とガイドライン2021で確認した内容です。医療広告ガイドラインと、そのQ&Aの原文は、読めていません。【要確認】',
  ],
  ask: [
    'どう配るか。院内でQRコードを渡すだけか、ホームページやLINEから誰でも開けるようにするか。',
    '商品名は、ご指示により添えました。広告の決まりの面でさしつかえないかは、保健所などでの確認が必要です。【要確認】',
    ...(gepMerit ? [
      `全員に出る説明の中で、商品名のすぐあとに、薬の長所についての文が続きます。${q(gepMerit)}ラスミジタン（商品名：レイボー）についても、同じ形の文があります。これが、医療用の薬を一般の方に広告することにあたらないか。指針の原文と、保健所での確認が必要です。【要確認】`,
      '案。全員に出る説明からは商品名を外し、その薬を記録した方の、表の行の名前だけに出す方法もあります。',
    ] : []),
    '問い合わせ先を載せるかどうか。',
    '患者さんが自分で開くクリニックのウェブアプリが、広告の決まりの上でどう扱われるかを、医療広告ガイドラインのQ&Aの原文でご確認ください。',
  ],
  where: 'アドバイス画面の商品名は `medNew.items`、`medClasses` の各行の `label`、`text.mohMultiNote`' + (A.medClasses.some(c => /商品名/.test(c.tableNote || '')) ? ' と、`medClasses` の各行の `tableNote`' : '') + '。記録の画面のボタンは `CONFIG.options.presetMeds`',
  demos: [],
  ev: ['F:B03', 'F:B11', 'FM:23', 'F:C04', 'FM:22', 'F:B08', 'F:C03', 'FM:11'],
});
item({
  title: '原本で確認できていない資料', tags: ['要確認'],
  short: '電子添文、学会の新しいガイドライン、行政の通知とガイドライン',
  now: [
    'この作業では、『頭痛の診療ガイドライン2021』の本文と、PubMedの論文だけを、直接読めました。',
    '次の資料は、検索の要約しか見られていません。患者さんに案内する前に、原本でご確認ください。',
    '**電子添文**（ラスミジタン（商品名：レイボー）、リメゲパント（商品名：ナルティーク）、アトゲパント（商品名：アクイプタ））　薬の使いすぎによる頭痛についての注意、眠気・めまいと運転についての注意、1日の量の上限、効能。',
    '**日本頭痛学会「CGRP関連新規片頭痛治療薬ガイドライン（暫定版）」**　リメゲパントとアトゲパントの項目。',
    '**国際頭痛分類 第3版の原典**　基準の日数は、ガイドライン2021にのっている表で確認しました。',
    '**厚生労働省の通知など**　プログラムの医療機器該当性に関するガイドライン、医療広告ガイドラインとQ&A、医薬品等適正広告基準。',
    ...(unsBy.F ? [`制度について調べた内容のうち${unsBy.F}件は、原文でも、別の検索でも、確かめられませんでした。根拠の一覧には、のせていません。まちがいと決まったわけではなく、確かめられなかった、という意味です。`] : []),
    '根拠の一覧では、ガイドラインの内容を、短くまとめてのせています。本文の長い写しは、していません。',
  ],
  why: [
    '作業した環境から、これらのサイトを開けなかったためです。',
    'ガイドライン2021の本には、複製についての注意書きがあります。',
  ],
  ask: [
    '確認の結果、文面や数字を変える必要があれば、お知らせください。',
    '根拠の一覧の、のせ方で気になる点があれば、お知らせください。',
  ],
  where: '―',
  demos: [],
  ev: ['B:W-02', 'F:C07', 'B:W-06', 'B:W-07', 'B:W-08', 'B:W-09', 'BM:17', 'F:C08', 'F:C09', 'A:A33', 'A:A18', 'F:G12', 'FM:14'],
});
G.forEach((g, i) => { g.to = i + 1 < G.length ? G[i + 1].from : items.length; });
const noOfTitle = word => { const f = items.filter(it => it.title.indexOf(word) >= 0); if (f.length !== 1) throw new Error('参照先が1つに決まりません: ' + word); return f[0].no; };
const noOf = word => { const f = items.filter(it => it.title.indexOf(word) >= 0); if (f.length !== 1) throw new Error('参照先が1つに決まりません: ' + word); return f[0].no; };
items.forEach(it => ['now', 'why', 'ask'].forEach(k => { it[k] = it[k].map(s => s.replace(/\{\{(.+?)\}\}/g, (m, w) => noOf(w))); }));
items.forEach(it => { it.where = it.where.replace(/\{\{(.+?)\}\}/g, (m, w) => noOf(w)); });

/* 見本の例がすべて、どこかの項目で紹介されているか */
const usedDemos = new Set(); items.forEach(it => it.demos.forEach(d => usedDemos.add(d)));
const unusedDemos = EX.list.map(e => e.id).filter(id => !usedDemos.has(id));

/* ---------- CHECKLIST.md ---------- */
const TAGS = {
  'ガイドライン': '『頭痛の診療ガイドライン2021』の本文にある数字や内容です。',
  '論文': '論文（PubMedで確認）を参考にしています。',
  '仮の値': '資料に数字がなく、このアプリで決めた目安です。',
  '院長の判断': '資料だけでは決められない点です。',
  '要確認': '原本や実際の機器で、確かめられていない点があります。',
};
const tagStr = it => it.tags.map(x => '【' + x + '】').join('');
const top = items.filter(it => it.top && !it.decided);
const decidedItems = items.filter(it => it.decided);
let md = `# ${TITLE} 確認リスト

患者さんに案内する前に、院長に見ていただきたい点をまとめました。
アドバイスを出す基準と文面は、ひとまずガイドラインに沿った案を、初期値として入れてあります。

## 進め方（院長にお願いしたいこと）

1. まず、下書き版のまま、公開用のアドレスに置いてよいかを、お知らせください。置くと、見本の画面を開けるようになります。検索サイトに出ないようにする指定は入れていますが、アドレスを知っている人は開けます。
2. 見本を開いて、「先に見ていただきたい点」の${top.length}個をご確認ください。
3. お返事は、項目の番号と、「このまま」か「変える（どう変えるか）」だけで足ります。
4. 残りの項目は、そのあとで、お時間のあるときにご確認ください。
5. 患者さんに案内するのは、確認が済み、「${CONFIG.app.draftLabel || '下書き版'}」の印を外してからです。

制度の面（項目${noOfTitle('医療機器プログラム')}・${noOfTitle('医療広告')}）は、窓口への相談に日数がかかるかもしれません。1 の前に相談するかどうかも、お知らせください。

## 院長のご判断で決まったこと（${DECIDED}）

次の${decidedItems.length}項目は、お返事をいただきました。設定と文書に反映しています。

${decidedItems.map(it => '- **[' + it.title + '](#' + it.key + ')**（項目' + it.no + '）　' + it.decided[0]).join('\n')}

基準の数字の案は、そのままでよい、とのご判断でした。項目ごとの細かい問いは、残してあります。お時間のあるときに、ご確認ください。

## この文書の読み方

- 項目は全部で${items.length}個です。まず「先に見ていただきたい点」の${top.length}個だけでも、ご確認ください。
- 「いまの設定」は、\`plus/index.html\` の先頭の \`CONFIG\` に入っている初期値です。ほとんどは \`CONFIG.advice\` の中にあります。
  注意書き、保存場所、タブの名前、薬のボタンは、\`CONFIG.notices\`、\`CONFIG.app\`、\`CONFIG.text\`、\`CONFIG.options\` にあります。「変えるとき」に \`notices.\`、\`app.\`、\`options.\`、\`CONFIG.text.\` と書いたものが、それです。この文書の数字と文面は、設定から自動で入れています。
- それぞれの根拠は、[\`CHECKLIST_根拠.md\`](CHECKLIST_根拠.md) にまとめました。
- 直す場所と直し方は、[\`README.md\`](README.md) に書きました。
- 各項目の「変えるとき」は、設定を直す人のためのメモです。院長は、読み飛ばしてかまいません。

## 印の意味

| 印 | 意味 |
|---|---|
${Object.keys(TAGS).map(k => '| 【' + k + '】 | ' + TAGS[k] + ' |').join('\n')}

文の中の【要確認】は、その文の内容を、原本や実際の機器で確かめられていない、という印です。

この文書で「薬の日数に注意が出ている」とは、薬の日数が「${ST.approach}」以上のことです。「${ST.over}」のときと、「続いている」のカードが出ているときも、ふくみます。

## 見本の開き方

- 項目ごとの「見本」は、リンクになっています。リンクは、下書き版を公開用のアドレスに置いたあとで開けます。アドレスは、次の形です。
  \`${DEMO_URL}?demo=＜id＞#advice\`
- 見本の画面の上で、種類を切り替えることもできます。そこには、「${EX.list[3].title}」のように、番号つきの題が並びます。各項目の「見本」にも、同じ番号を書いています。見本の記録は、保存されません。
- 見本のアドバイス画面のいちばん下に、「${X.reviewToggleOn}」のボタンがあります。すべてのカードの文を、一度に確認できます（数字は例です）。カード以外の文（表の説明、カードがないときの文など）は、見本の例でご確認ください。カードの中でも、合わせた日数の行と、記録に出てきた薬の名前の行は、確認用の表示には出ません。ゲパントやラスミジタンの記録があるときに足す文（項目${noOfTitle('ゲパント（商品名')}）も、出ません。${demoList(['fukusuu-11', 'nsaids-12', 'awasete-nozoku'])}でご確認ください。${X.reviewAlt ? '場面によって入れ替わる文と、足す文には、「' + X.reviewAlt + '」のしるしが付きます。' + (reviewNauseaPlain ? 'ただし、吐き気の記録があるときに足す1文は、しるしなしで出ます。' : '') : ''}

## ご依頼との対応

| ご依頼 | この写しでの扱い | 項目 |
|---|---|---|
| 生活の工夫（非薬物療法）が中心 | 生活のヒントは入れました。ただし画面では、薬と受診についての表示が上、生活のヒントが下です。全員に出る説明も、薬の使い方が先です。この並びでよい、とのご判断です | ${noOfTitle('きっかけ（寝不足')}〜${noOfTitle('「' + X.basicTitle + '」の文面')}、${noOfTitle('カードの並び順')} |
| 頭痛薬を飲むタイミング | 全員に出る説明に、早めに飲むことの文を入れました。記録から「遅めの日」を問いかけるカードは、出さない場面があります | ${noOfTitle('薬を飲むタイミング')}、${noOfTitle('「' + X.medTitle + '」の文面')} |
| きちんと使って抑える（MUHを避ける） | 全員に出る説明に、がまんしすぎないことの文を入れました。記録からのカードは、頭痛や薬の日が多い方には出しません | ${noOfTitle('つらい頭痛の日に')}、${noOfTitle('「' + X.medTitle + '」の文面')}、${noOfTitle('「' + X.basicTitle + '」の文面')} |
| MOHになりにくい薬（ゲパント、レイボー） | ゲパントも、ラスミジタン（商品名：レイボー）も、「起こしにくいと考えられています」としました。どちらも、日数の目安の計算に入れていません。${DECIDED}のご判断で、ラスミジタンの扱いを変えました | ${noOfTitle('レイボー）の扱い')}、${noOfTitle('ゲパント（商品名')} |
| 複合鎮痛薬は10日以内 | 「月${com.limitDays}日以上」で「${ST.over}」としました。${com.limitDays}日ちょうどで注意を出します。このままでよい、とのご判断です | ${noOfTitle('画面での言い方')} |
| ご依頼に、名前の出ていなかった表示 | 薬の日数の段階ごとの注意、受診をすすめるカード、予防の治療の相談、薬の効き目、前兆、前の${P}日とのくらべ。記録が少ないときなどのお知らせ、画面の上の注意書きと断り書き。「ガイドラインに沿った案」として入れました。いらないものがあれば、お知らせください | ${noOfTitle('薬の種類ごとの')}〜${noOfTitle('薬の日数の表')}、${noOfTitle('強い頭痛が')}、${noOfTitle('薬の効き目')}、${noOfTitle('前兆')}〜${noOfTitle('前の' + P + '日とのくらべ')}、${noOfTitle('記録が少ないとき')}、${noOfTitle('薬の記録だけで')}、${noOfTitle('断り書きと')} |

## 先に見ていただきたい点（${top.length}個）

${top.map((it, i) => (i + 1) + '. **[' + it.title + '](#' + it.key + ')**（項目' + it.no + '）\n   - ' + it.short + '\n   - ' + (it.topAsk || it.ask[0]).replace(/\*\*/g, '') + (it.topMore ? it.topMore().map(x => '\n   - ' + x).join('') : '')).join('\n')}

## 一覧

| 項目 | 内容 | いまの設定 | 印 | 確認 |
|---|---|---|---|---|
${G.map(g => '| | **' + g.title + '** | | | |\n' + items.slice(g.from, g.to).map(it => '| ' + it.no + ' | [' + it.title + '](#' + it.key + ') | ' + it.short + ' | ' + tagStr(it) + ' | ' + (it.decided ? (it.done ? '済' : '一部済') : '□') + ' |').join('\n')).join('\n')}

## くわしい説明
`;
G.forEach(g => {
  md += '\n### ' + g.title + '\n' + (g.lead ? '\n' + g.lead + '\n' : '');
  items.slice(g.from, g.to).forEach(it => {
    md += `
<a id="${it.key}"></a>

#### ${it.no}. ${it.title}

${tagStr(it)}
${it.decided ? '\n**院長のご判断（' + DECIDED + '）**　' + it.decided.join('') + '\n' : ''}
**いまの設定**

${it.now.map(s => '- ' + s).join('\n')}

**理由**

${it.why.map(s => '- ' + s).join('\n')}

**確認していただきたいこと**

${it.ask.map(s => '- ' + s).join('\n')}

**変えるとき**　${it.where}
${it.demos.length ? '\n**見本**　' + demoList(it.demos) + '\n' : ''}${it.ev.length ? '\n**根拠**　[根拠の一覧の「' + it.no + '」](CHECKLIST_根拠.md#' + it.key + ')\n' : '\n**根拠**　資料はありません。このアプリでの決めごとです。\n'}`;
  });
});
md += `
## 確認が済んだら

ここから下は、設定を直す人の手順です。院長にお願いするのは、お返事までです。

1. 直すところを \`CONFIG\` で直す（ほとんどは \`CONFIG.advice\` の中です）。直し方は [\`README.md\`](README.md) の「基準と文面を直す場所」を見てください
2. テストを実行する（\`node plus/tests/advice.test.js\`）。使い方は \`README.md\` の「テスト」にあります
3. この確認リスト、根拠の一覧、\`README.md\` の数字と文を、新しい設定に合わせて直す
4. 「${CONFIG.app.draftLabel || '下書き版'}」の印を外す。手順は \`README.md\` の「正式版にするとき」にあります
5. 正式版として \`main\` に入れる。手順は \`README.md\` の「公開のしかた」と「正式版にするとき」にあります

わからない点は、そのまま言葉でお知らせください。こちらで設定を直します。
`;
fs.writeFileSync(OUT + 'CHECKLIST.md', md);

/* ---------- CHECKLIST_根拠.md ---------- */
/* 自分で本文を照合した文（X:〜） */
const OWN = {
  pill: { ref: 'X:pill', kind: 'g', text: 'ガイドラインは、前兆のある片頭痛では、エストロゲンを含有する経口避妊薬は原則禁忌であるとしている。', locator: 'CQ II-1-14 本p.127', citation: '', note: '' },
};
const counts = { g: 0, p: 0, w: 0 }, seen = new Set();
let ev = '';
G.forEach(g => {
  const its = items.slice(g.from, g.to).filter(it => it.ev.length);
  if (!its.length) return;
  ev += '\n## ' + g.title + '\n';
  its.forEach(it => {
    const list = it.ev.map(ref => (ref.indexOf('X:') === 0 ? OWN[ref.slice(2)] : evidence(ref))).filter(Boolean);
    list.forEach(e => { if (!seen.has(e.text)) { seen.add(e.text); counts[e.kind]++; } });
    ev += `\n<a id="${it.key}"></a>\n\n### ${it.no}. ${it.title}\n\n` + list.map(evLine).join('\n') + '\n';
  });
});
/* 調査の中だけで使う覚え書き（照合の記録）が、出典の行に残らないようにする */
ev = ev.replace(/。?\s*verified_primary\s*=\s*(?:true|false)[^）\n]*/g, '');
const noDoiRefs = noDoi.filter((r, i) => noDoi.indexOf(r) === i);
const done = Object.keys(TOPICS).filter(k => VER[k]), notDone = Object.keys(TOPICS).filter(k => !VER[k]);
const unsParts = Object.keys(TOPICS).filter(k => unsBy[k]).map(k => TOPIC_NAMES[k] + '：' + unsBy[k] + '件');
const noEv = items.filter(it => !it.ev.length).map(it => it.no);
const head = `# ${TITLE} 根拠の一覧

[\`CHECKLIST.md\`](CHECKLIST.md) の項目ごとに、基準と文面の根拠をまとめました。番号は、確認リストの項目の番号と同じです。
${noEv.length ? '項目' + noEv.join('・') + 'は、表示や使い方についての決めごとで、もとになる資料がありません。この一覧には、のせていません。\n' : ''}
## 調べ方

- 『頭痛の診療ガイドライン2021』は、日本神経学会のサイトで公開されている本文を読みました。
- 論文は、PubMedで抄録か全文を確認しました。それぞれにDOIのリンクを付けています。${noDoiRefs.length ? 'DOIの登録がない論文（' + noDoiRefs.length + '本）には、PubMedのリンクを付けています。' : ''}
- 添付文書、学会の新しいガイドライン、行政の通知は、原本を開けませんでした。検索の要約だけを見ています。
- 調べた内容は、あとでもう一度、もとの資料と1つずつ照らし合わせました（照合）。${notDone.length ? '照合が済んだ分野：' + (done.length ? done.map(k => TOPIC_NAMES[k]).join('、') : 'なし') + '。' : done.length + 'つの分野すべてで、照合が済んでいます。'}
- 照合で訂正があった文は、訂正後の文をのせています。その文には「照合で文を直しました」と書いてあります。
${notDone.length ? '- **照合がまだ済んでいない分野**：' + notDone.map(k => TOPIC_NAMES[k]).join('、') + '。この分野の文は、照合の前のものです。\n' : ''}
## この一覧にのせなかった文

${unsTotal ? `- 照合で裏づけが取れなかった文が、${unsTotal}件ありました（${unsParts.join('、')}）。この一覧には、のせていません。
${unsBy.F ? `- 制度の分野の${unsBy.F}件は、行政の通知やガイドラインの内容を、検索の要約から書いたものです。照合のときに、行政のサイトを開けず、検索の回数にも限りがあったため、確かめ直しができませんでした。「まちがい」と決まったわけではありません。「確かめられなかった」という意味です。
` : ''}${unsBy.B ? `- ゲパント・ラスミジタンの分野の${unsBy.B}件は、リメゲパント（商品名：ナルティーク）の電子添文の記載についての文です。記載があるとも、ないとも、確かめられませんでした。
` : ''}- これらの内容は、根拠としては使っていません。確認リストでは、「原文でご確認ください」という形で書いています。` : '- 照合で裏づけが取れなかった文は、ありませんでした。'}
${bgTotal ? `- ほかに、資料で確認できていない覚え書きが${bgTotal}件ありました。これも、のせていません。
` : ''}
## 印の意味

| 印 | 意味 | この一覧での数 |
|---|---|---|
| 〔ガイドライン〕 | 『頭痛の診療ガイドライン2021』の本文で確認した内容。CQの番号と、本のページを付けています | ${counts.g} |
| 〔論文〕 | PubMedで確認した論文。動物の実験、対照のない試験、総説もふくみます。種類は文の中に書いています | ${counts.p} |
| 〔検索の要約のみ〕 | 検索の結果に表示された要約だけを見たもの。**原本は確認できていません。** 患者さんに案内する前に、原本での確認が必要です | ${counts.w} |

同じ文が、いくつかの項目に出ることがあります。数は、同じ文を1つと数えたものです。

## 読むときの注意

- ここにあるのは、資料に書かれている内容を、短くまとめたものです。クリニックの方針や、治療のすすめではありません。
- 資料をまとめた文は、調べたときの書き方（「である」の形、専門の言葉）のままです。MOHは「薬の使いすぎによる頭痛」、NSAIDsは痛み止めの一種（ロキソプロフェン、イブプロフェンなど）のことです。
- 薬の名前は、資料の書き方のままです。英語の一般名で書いた所があります。lasmiditan はラスミジタン（商品名：レイボー）、rimegepant はリメゲパント（商品名：ナルティーク）、atogepant はアトゲパント（商品名：アクイプタ）、ubrogepant はウブロゲパント（日本での承認の状況は、確認できていません）です。olcegepant（オルセゲパント）はゲパントの一種、almotriptan（アルモトリプタン）はトリプタンの一種です。
- 「このアプリで決めた目安」の数字には、もとになる資料がありません。その場合は、参考にした資料だけをのせています。
- 薬の承認や添付文書は変わります。ここに書いた内容は、2026年12月に調べた時点のものです。
- 制度の章（F）は、法律の判断ではありません。論点の整理です。
`;
fs.writeFileSync(OUT + 'CHECKLIST_根拠.md', head + ev);

/* ---------- 作ったあとの点検（画面に出すだけ） ---------- */
console.log('出力先', OUT);
console.log('CHECKLIST.md', md.length, '文字 ／ CHECKLIST_根拠.md', (head + ev).length, '文字');
console.log('項目', items.length, '先に見る', top.length, '根拠の数', JSON.stringify(counts), '照合済み', done.join(''), '未', notDone.join('') || 'なし');
console.log('裏づけなしで、のせなかった数（分野ごと）', JSON.stringify(unsBy), '覚え書き', bgTotal);
if (dropped.length) console.log('項目から参照したが、のせなかった文:', dropped.join(' / '));
if (unusedDemos.length) console.log('どの項目にも出てこない見本:', unusedDemos.join(', '));
if (noDoiRefs.length) console.log('DOI のない論文:', noDoiRefs.join(', '));
const bad = [];
[['CHECKLIST.md', md], ['CHECKLIST_根拠.md', head + ev]].forEach(([name, s]) => {
  ['undefined', 'NaN', '[object Object]', '{{', '{period}', '{limit}', '{n}', 'verified_primary', 'WebSearch'].forEach(w => { if (s.indexOf(w) >= 0) bad.push(name + ' に「' + w + '」'); });
  /* 古い言い方が残っていないか（「増えています」は、頭痛の日数のカードの見出しだけに使う） */
  ['判定', '増えてきています'].forEach(w => { if (s.indexOf(w) >= 0) bad.push(name + ' に、古い言い方「' + w + '」'); });
  if (s.split(card('trend_up').title.replace(/\{period\}/g, P)).join('').indexOf('増えています') >= 0) bad.push(name + ' に、古い言い方「増えています」（頭痛の日数のカードの見出し以外）');
});
if (bad.length) { console.log('× 点検で見つかったもの:', bad.join(' / ')); process.exitCode = 1; }

/* ---------- 点検：手で書いた引用（「」の中の文）が、いまの設定の文と合っているか ----------
   「」の中の文（6文字以上）が、設定の文にも、下の一覧にもないときは、知らせる。
   設定の文を変えたあとで、古い言い方の引用が残るのを防ぐため。
   下の一覧は、設定にはない引用（ガイドラインの言葉、ご依頼の言葉、たとえの言い方、説明書きの見出し）。数字は、ちがっていてもよい。 */
const QUOTE_OK = ['MOHになりにくい', 'まだはっきりわかっていません', 
  "先に見ていただきたい点",
  "10日までは大丈夫",
  "10日になったら注意",
  "MUHを避ける",
  "一般名（商品名：〇〇）",
  "15日以上ではなく10日以上の服用で診断される",
  "複合鎮痛薬は10日",
  "◯日まで飲んでよい",
  "◯日以内なら安心",
  "1か月に10日以上",
  "1か月に15日以上",
  "複合鎮痛薬は10日以内",
  "10日までは目安の内側",
  "月14日まで",
  "月10日を超えない",
  "MOHになりにくい薬剤としてゲパントやレイボー",
  "その他の治療薬",
  "慢性投与されてもMOHをきたさないことが明らかとなった",
  "はっきりしない",
  "CGRP関連新規片頭痛治療薬ガイドライン",
  "誘発しにくい",
  "頻回なら治療方針を再検討",
  "薬の名前の読み取り方",
  "週に2日以下",
  "1週間のなかで2〜3日以上の使用は避ける",
  "1種類以上の薬を、3か月をこえて定期的に",
  "薬物乱用頭痛",
  "ほかに最適な診断がない",
  "使いすぎの状態",
  "あなたの頭痛は薬のせいです",
  "あなたは〇〇の可能性があります",
  "早めに、しっかり使う",
  "日数を数える",
  "頭痛があるときは、頭痛薬をきちんと使って抑える（MUHを避ける）",
  "我慢服用は避け、できる限り早期服用",
  "MOHのリスクを考慮しながらも、我慢服用は避け、できる限り早期服用をすること",
  "8日をこえる",
  "早く飲めば慢性化を防げる",
  "頭痛薬をきちんと使って抑える",
  "3回は効果を試すのが一般的",
  "3回の発作のうち少なくとも2回で有効か",
  "服用2時間後の頭痛の消失または明らかな軽減",
  "支障はないが、無効である可能性がある",
  "片頭痛発作が月に2回以上、あるいは生活に支障をきたす頭痛が月に3日以上",
  "月に2回以上",
  "支障が3日以上",
  "頭痛の日÷記録した日",
  "知っておく・整える・備える",
  "誘因を避ける",
  "誘因を避けることが重要",
  "頭痛薬を飲む日のお酒については、医師や薬剤師に確認してください。",
  "片頭痛の発作であること",
  "頭痛が午前から始まる割合は、もともと50%くらい",
  "薬の使いすぎが、朝の頭痛の原因になる",
  "もともと50%くらい",
  "静かな暗い場所で休む",
  "入浴を控える",
  "片頭痛の発作中や、激しい頭痛のときは行わない",
  "200 mg/日以上の連用には注意",
  "運動で急に強い頭痛が出たときは受診",
  "もとのアプリと入れ替えるとき",
  "原文で確かめていただきたい点",
  "あなたは〇〇です",
  "〇〇の可能性があります",
  "プログラムの医療機器該当性に関するガイドライン",
  "使いすぎを防げる",
  "商品名：〇〇",
  "CGRP関連新規片頭痛治療薬ガイドライン（暫定版）",
  "基準と文面を直す場所",
  "正式版にするとき",
  "公開のしかた",
  "変える（どう変えるか）",
  "薬の日数に注意が出ている",
  "遅めに飲んだ日",
  "同じきっかけを3日以上",
  "記録が10日より少ないとき",
  "アドバイスを出す基準",
  "ガイドラインに沿った案",
];
const cfgStrs = [];
(function walk(v) { if (typeof v === 'string') cfgStrs.push(v); else if (v && typeof v === 'object') Object.keys(v).forEach(k => walk(v[k])); })(CONFIG);
EX.list.forEach(e => { cfgStrs.push(e.title); cfgStrs.push(e.note || ''); });
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cfgRes = cfgStrs.filter(s => s.length >= 2).map(s => ({ s, re: new RegExp(reEsc(s).replace(/\\\{[a-z]+\\\}/g, '.{1,40}?')) }));
const cfgPlain = cfgStrs.join('\n').replace(/\{period\}/g, P).replace(/\|/g, '');
const noDigits = s => s.replace(/[0-9０-９]+/g, '#');
const quoteOk = new Set(QUOTE_OK.map(noDigits));
const strayQuotes = [];
let curNo = '';
md.split('\n').forEach(line => {
  const h = line.match(/^#### (\d+)\./); if (h) curNo = h[1];
  let depth = 0, start = -1;
  for (let k = 0; k < line.length; k++) {
    if (line[k] === '「') { if (depth === 0) start = k; depth++; }
    else if (line[k] === '」' && depth > 0) {
      depth--;
      if (depth > 0) continue;
      const qt = line.slice(start + 1, k);
      if (qt.length < 6) continue;
      const ok = cfgPlain.indexOf(qt) >= 0 || quoteOk.has(noDigits(qt))
        || cfgRes.some(r => { const m = r.re.exec(qt); return !!m && (m[0].length === qt.length || (r.s.length >= 6 && m[0].length >= qt.length * 0.5)); });
      if (!ok) { const w = (curNo ? '項目' + curNo : 'はじめの部分') + '「' + qt + '」'; if (strayQuotes.indexOf(w) < 0) strayQuotes.push(w); }
    }
  }
});
if (strayQuotes.length) {
  console.log('× 設定の文と合わない引用があります（設定の文が変わったか、書きまちがいです。項目の文を直すか、QUOTE_OK に足してください）:');
  strayQuotes.forEach(w => console.log('   ' + w));
  process.exitCode = 1;
}
warnIfChanged();
