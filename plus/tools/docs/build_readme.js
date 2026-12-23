/* plus/README.md を作る。数字と文面は、すべて plus/index.html の設定から入れる（書き写しのまちがいを防ぐ）。
   出力先は common.js の OUT（HD_OUT で変えられる）。テストの結果の数字は common.js の RESULTS の1か所だけ */
const { fs, CONFIG, H, EX, A, cls, titleOf, OUT, RESULTS, rootText, painLabel, impactLabel, effectLabel, reviewNauseaPlain } = require('./common.js');
const P = A.periodDays, M = A.moh, F = A.frequency, U = A.untreated, SV = A.severe, PM = A.painMissing, E = A.effect, L = A.late, T = A.trend, TR = A.trigger, MS = A.mens, W = A.weekend, MO = A.morning, AT = A.attack;
const X = A.text, tag = X.levelTags, st = X.medStateTags;
const all = A.medClasses.concat([A.unknownClass]);
const tri = cls('triptan'), sim = cls('simple'), com = cls('combo');
const months = Math.round(M.sustainedWindows * P / 30);
const pct = x => Math.round(x * 100) + '%';
const q = s => '「' + s + '」';
const lim = c => (c.countTowardMoh && c.limitDays ? '月' + c.limitDays + '日以上' : '目安なし');
const cau = c => (c.countTowardMoh && c.cautionDays ? '月' + c.cautionDays + '日以上' : '―');
const yn = b => (b ? '入れる' : '入れない');
const classRows = all.map(c => '| ' + [c.label, lim(c), cau(c), yn(c.countTowardMoh), yn(c.acute), (c.keywords || ['（上のどれにも当てはまらない名前）']).join('、')].join(' | ') + ' |').join('\n');
const allCards = H.allCards();
/* 見本の表の「出るアドバイス」は、画面と同じ順に並べる（まず確認したいこと＝医師に相談→注意→ヒント、よい点、あなたの記録から） */
const cardOf = id => allCards.find(x => x.id === id) || { group: 'pattern', level: 'info' };
const GR = { priority: 0, good: 1, pattern: 2 }, LVR = { alert: 0, caution: 1, info: 2, good: 3 };
const screenOrder = ids => ids.map((id, i) => [id, i]).sort((a, b) => {
  const ca = cardOf(a[0]), cb = cardOf(b[0]);
  return (GR[ca.group] - GR[cb.group]) || (ca.group === 'priority' ? LVR[ca.level] - LVR[cb.level] : 0) || (a[1] - b[1]);
}).map(x => x[0]);
/* きっかけのカードは、画面の見出しの形で書く（日数は例ごとにちがうので ◯） */
const exTitle = id => id.indexOf('trigger_') === 0 ? A.cards.trigger.title.replace('{name}', CONFIG.options.triggers.find(x => 'trigger_' + x.id === id).label).replace('{n}', '◯') : titleOf(id);
const exRows = EX.list.map(e => '| `' + e.id + '` | ' + e.title + ' | ' + screenOrder(e.expect).map(exTitle).join('<br>') + ' |').join('\n');
const levelOf = id => { const c = allCards.find(x => x.id === id); if (!c) throw new Error('カードがありません: ' + id); return c.level === 'good' ? '（' + X.goodTitle + '）' : tag[c.level]; };
const t = id => q(A.cards[id].title.replace(/\{period\}/g, P));
const row = (id, cond) => '| ' + t(id) + ' | ' + levelOf(id) + ' | ' + cond + ' |';
const navLabel = k => CONFIG.text.nav[k].replace(/\|/g, '');
const slotLabel = id => CONFIG.options.timeSlots.find(s => s.id === id).label;
const sep = a => a.filter(s => s !== ' ').map(q).join('') + (a.indexOf(' ') >= 0 ? 'や空白' : '');
/* 薬の名前の読み取りの例は、実際の計算の結果をそのまま表にする（説明と動きがずれないようにするため） */
const nameSamples = ['ロキソニンSプレミアム', 'イブとロキソニン', 'ロキソニン、ナウゼリン', 'プリンペラン ロキソニン', 'ごしゅゆとう', 'セデス・ハイ', '頭痛薬', 'イブロキソニン', '市販のロキソニン', '市販 ロキソニン', 'ライブ', '頭痛薬、ロキソニン', 'リメゲパント 予防'];
const nameRows = nameSamples.map(n => '| ' + n + ' | ' + H.classifyAll(n).map(id => cls(id).label).join('　＋　') + ' |').join('\n');
/* 設定の文のうち、「もとの「頭痛ダイアリー」」と書いてあるもの（リポジトリ直下に置くときに、直す文） */
const refs = [];
(function walk(o, path) {
  if (typeof o === 'string') { if (o.indexOf('もとの「頭痛ダイアリー」') >= 0) refs.push({ path, text: o }); return; }
  if (Array.isArray(o)) { o.forEach((v, i) => walk(v, path + ' の' + (i + 1) + '番目')); return; }
  if (o && typeof o === 'object') Object.keys(o).forEach(k => walk(o[k], path ? path + '.' + k : k));
})(CONFIG, '');
const ORIG = {
  disclaimer: rootText('disclaimer', 'このページは記録用です。診断や治療の判断はできません。'),
  preventiveMedNote: rootText('preventiveMedNote', '毎日決まって飲む予防の薬は、ここに書かなくてよいです。頭痛のときに飲んだ薬だけを記録してください。'),
  storageWhere: rootText('storageWhere', '保存先：このスマホ（この端末のブラウザの中）'),
  dangerDesc: rootText('dangerDesc', 'この端末に保存されているすべての記録を消します。先に「書き出し」をしておくと安心です。'),
};
const refRows = refs.map(r => {
  const key = r.path.split('.').pop().replace(/ の\d+番目$/, '');
  const back = ORIG[key] ? '次の文に戻す：' + ORIG[key] : 'この1文を消す';
  return '| `' + r.path.replace(/ の(\d+)番目$/, '` の$1番目') + (/番目$/.test(r.path) ? '' : '`') + ' | ' + r.text + ' | ' + back + ' |';
}).join('\n');
const iconName = (require('./common.js').html.match(/apple-mobile-web-app-title" content="([^"]*)"/) || [])[1] || '';
const draftNotes = EX.list.filter(e => (e.note || '').indexOf('院長の確認が必要') >= 0);
const ORIG_VERSION = rootText('version', '1.0.0');
const draft = CONFIG.app.draftLabel;
const titleTag = (require('./common.js').html.match(/<title>([^<]*)<\/title>/) || [])[1] || '';
const hasNoindex = /<meta name="robots" content="noindex">/.test(require('./common.js').html);

const md = `# ${CONFIG.app.title}${draft ? '（' + draft + '）' : ''}

「頭痛ダイアリー」の写しに、「${navLabel('advice')}」の画面を足したものです。
記録を数えた結果をもとに、ふだんの生活で患者さん自身が工夫できることを表示します。

- **もとの頭痛ダイアリーは、そのまま残しています。** リポジトリ直下の \`index.html\` などは、変えていません。
- この写しは **下書き版** です。アドバイスを出す基準と文面は、医師の確認前です。
  - タイトルの横に「${draft}」と表示されます。
  - 検索サイトに出ないようにする指定（\`noindex\`）を${hasNoindex ? '入れています' : '入れていません'}。
- このアプリは、記録を決まった基準で数えて表示するものです。診断はしません。
- 確認していただきたい点は [\`CHECKLIST.md\`](CHECKLIST.md)、その根拠は [\`CHECKLIST_根拠.md\`](CHECKLIST_根拠.md) にまとめました。

## 院長に読んでいただきたいところ

- この文書は、この冒頭と、「見かた」「公開のしかた」「知っておいていただきたい点」だけで足ります。ほかは、あとで設定を直す人のための説明です。
- 次にしていただくことは、[\`CHECKLIST.md\`](CHECKLIST.md) の「進め方」に書きました。
- もとのアプリとこの写しを、同じブラウザで同時に開いたままにすると、記録が消えることがあります。くわしくは「知っておいていただきたい点」にあります。

## もとのアプリとの関係

| | もとの頭痛ダイアリー | プラス（この写し） |
|---|---|---|
| 置き場所 | リポジトリ直下 | \`plus/\` フォルダ |
| 公開後のURL | \`https://ftzhc.github.io/headache-diary/\` | \`https://ftzhc.github.io/headache-diary/plus/\` |
| 画面 | ${['record', 'month', 'doctor', 'settings'].map(navLabel).join('／')} | 左の4つ＋**${navLabel('advice')}** |
| 記録の保存先 | その端末のブラウザの中（\`localStorage\`） | 同じ場所。同じブラウザで開けば、同じ記録です |
| 外部への送信 | なし | なし |

- この写しは、いまは作業ブランチにあります。\`main\` に入れると、上のURLで公開されます。入れるまで、公開ページには出ません。
- 写しを公開しても、もとのアプリのプログラムは変わりません。ただし、同じブラウザでは同じ記録を使います。写しで記録を消すと、もとのアプリの記録も消えます。

## 見かた

| 開き方 | 表示されるもの |
|---|---|
| \`…/plus/\` | 自分の記録。アドバイスは、下のタブ「${navLabel('advice')}」 |
| \`…/plus/?demo#advice\` | 標準の見本の記録（保存されません） |
| \`…/plus/?demo=＜見本のid＞#advice\` | アドバイスの例ごとの見本（下の表の${EX.list.length}件）。見本の画面の上で、種類を切り替えられます |

- 見本（\`?demo\`）のときだけ、アドバイス画面のいちばん下に「${X.reviewToggleOn}」のボタンが出ます。
  押すと、記録に関係なく、${allCards.length}枚のカードの文を一度に確認できます（数字は例です）。
${X.reviewAlt ? '  場面によって入れ替わる文と、足す文には、「' + X.reviewAlt + '」のしるしが付きます。' + (reviewNauseaPlain ? 'ただし、吐き気の記録があるときに足す1文は、しるしなしで出ます。' : '') + '\n' : ''}- 文面の確認には、この「すべて表示」が便利です。出る条件の確認には、下の見本の例が便利です。
- カードの「${X.factLabel}」に足す次の3つの文は、確認用の表示には出ません。
  ${q(X.mohMulti.replace(/\{[a-z]+\}/g, '◯'))}は、見本の \`fukusuu-11\`、\`matomete\` で確認できます。
  ${q(X.medTableNames.replace('{names}', '〇〇'))}は、見本の \`matomete\`、\`shihan-8\` で確認できます。
  ${q(X.mohMultiNote)}は、見本の \`awasete-nozoku\` で確認できます。
- 薬の日数の表の文と、当てはまるカードがないときの文（${q(X.priorityNone)}など）も、確認用の表示には出ません。見本の画面と [\`CHECKLIST.md\`](CHECKLIST.md) で確認してください。
- 見本のidがまちがっているときは、標準の見本が出ます。
${X.reviewError ? '- 設定のまちがいなどで、確認用の表示だけを作れなかったときは、' + q(X.reviewError) + 'と出します。\n' : ''}- ふだんの計算もできないとき（\`periodDays\` のまちがいなど）は、確認用のボタンを押しても、この文は出ません。${q(X.errorNote)}が出たままになります。

## アドバイス画面のつくり

上から順に、次の内容を表示します。

1. **はじめの説明**：${q(X.introNote)}と、赤い枠の注意${q(X.topNotice)}
2. **${X.summaryTitle.replace('{period}', P)}**：${X.sumRecorded}／${X.sumHeadache}／${X.sumMed}。前の${P}日の数字も表示します（前の${P}日の記録が${T.minRecorded}日より少ないときは、出しません）
3. **${X.priorityTitle}**：受診や薬の使い方に関わるカード。「${tag.alert}」「${tag.caution}」「${tag.info}」の順に並べます。あわせて「${X.goodTitle}」も表示します
4. **${X.medTableTitle.replace('{period}', P)}**：自分の薬の日数の表
5. **${X.patternTitle}**：きっかけ、生理、土日、朝、痛み方に合わせた工夫
6. ${q(X.generalLead)}の一文で区切り、その下に、いつも同じ説明を表示します
   - **${X.medTitle}**（${A.medBasics.length}項目）と「${A.medNew.title}」
   - **${X.basicTitle}**（${A.basics.length}項目）
   - **${X.aboutTitle}**
7. いちばん下に、断り書き${q(CONFIG.notices.disclaimer)}を出します。${X.topNotice ? '受診の注意は、上の赤い枠に出しているので、ここではくり返しません。' : '受診の注意（`notices.emergency`）も、ここに出します。'}

- カードには、「${tag.alert}」「${tag.caution}」「${tag.info}」の印が付きます。「${X.goodTitle}」のカードには、印を付けていません。
- カードの中は、「${X.factLabel}」（記録を数えた結果）と「${X.tipsLabel}」に分けています。
- まだ1日も記録がないときは、はじめの文が${q(X.introEmpty)}に変わります。
- 計算の途中で問題が起きたときは、${q(X.errorNote)}と出し、いつも同じ説明だけを表示します。

## アドバイスを出す基準（初期値）

すべて \`plus/index.html\` の先頭にある \`CONFIG.advice\` の数字です。ここに書いた数字と文は、この説明を作るときに、設定から自動で入れました。
ガイドラインにもとづく数字と、このアプリで仮に決めた数字があります。区別は [\`CHECKLIST.md\`](CHECKLIST.md) に書きました。

### 期間

- 「直近${P}日」「その前の${P}日」「さらに前の${P}日」の3つの期間で数えます（今日をふくみます。暦の月ではありません）。
- 記録のない日は、「頭痛がなかった日」とはみなしません。数えない日として扱います。
- 今日より先の日付の記録は、数えません。

### 薬の種類と、日数の目安

数えるのは「飲んだ日数」です。同じ日に何回飲んでも1日です。

| 種類（画面の表示名） | 「${st.over}」になる日数 | 「${st.approach}」になる日数 | 目安の計算 | 「${X.sumMed}」 | 名前に入っている言葉 |
|---|---|---|---|---|---|
${classRows}

- 画面では「${X.medTableLimit.replace('{limit}', tri.limitDays)}」のように案内します。
- 目安の計算に入れる薬を2種類以上使い、どれも単独では「${st.over}」でないとき、合わせた日数（同じ日は1日）を見ます。月${M.multiLimitDays}日以上で「${st.over}」、月${M.multiCautionDays}日以上で「${st.approach}」です。
- ゲパントなど、目安の計算に入れない頭痛薬だけを飲んだ日は、合わせた日数に入れていません。その記録があるときは、画面にも${q(X.mohMultiNote)}と出します。
- 表には、${A.medTableAlways.map(id => '「' + cls(id).label + '」').join('')}の行を、0日でもいつも出します。薬の記録が1件もないときは、表のかわりに${q(X.medTableNone.replace('{period}', P))}と出します。
- 表の行と、カードの「${X.factLabel}」には、記録した名前を${q(X.medTableNames.replace('{names}', '〇〇'))}の形で出します。種類の名前と同じ名前は、出しません（たとえば「${tri.label}」とだけ記録したとき）。
- 種類によっては、行に短い説明（\`tableNote\`）を添えています。

### 薬の名前の読み取り方

薬の名前に、上の表の言葉が入っていれば、その種類として数えます。

- 全角と半角、ひらがなとカタカナ、大文字と小文字のちがいは、そろえてから調べます。
- 2つ以上の言葉に当てはまるときは、いちばん長い言葉を採用します。
- ${sep(A.nameSeparators)}で区切って書いた名前は、それぞれを別の薬として数えます。
- ${sep(A.nameJoinWords)}でつないだ名前は、区切ったすべてが辞書にあるときだけ、別の薬として数えます（「ごしゅゆとう」「セデス・ハイ」を切らないためです）。
- ${cls('antiemetic').label}・${cls('kampo').label}・${cls('prevent').label}の名前といっしょに頭痛薬の名前が書いてあるときは、頭痛薬も数えます。
- どの言葉にも当てはまらない名前は、「${A.unknownClass.label}」として、少ないほうの目安（月${A.unknownClass.limitDays}日以上）で数えます。

読み取りの例です。この説明を作るときに、実際の計算に通した結果です。

| 記録した名前 | 数える種類 |
|---|---|
${nameRows}

読み取りには、次の限界があります。

- 区切りを入れずに続けて書いた名前は、長いほうの言葉だけを採用します（上の表の「イブロキソニン」）。
- 書き方によって、結果が変わることがあります（上の表の「市販のロキソニン」と「市販 ロキソニン」）。
- 名前の一部が、たまたま辞書の言葉と同じになると、その種類として数えます（上の表の「ライブ」）。
- 辞書にある頭痛薬と、辞書にない名前をまとめて書いたときは、辞書にある薬だけを数えます（上の表の「頭痛薬、ロキソニン」）。
- 予防のために飲む薬でも、頭痛薬の名前で記録すると、頭痛薬を飲んだ日として数えます（上の表の「リメゲパント 予防」）。
- 製品ごとの成分までは見ていません。くわしくは [\`CHECKLIST.md\`](CHECKLIST.md) の「薬の名前からの種類分け」を見てください。

### 表のしるしと、「続いている」の決め方

- 表の行には、「${st.approach}」「${st.over}」「${st.sustained}」のしるしが付きます。
- 「続いている」は、${M.sustainedWindows}つの期間（約${months}か月）を、同じ決まりで1つずつ見て決めます。
  決まりは、「どれかの種類が単独で${st.over}」または「2種類以上を合わせた日数が${st.over}」です。${M.sustainedWindows}つの期間とも当てはまるとき、「続いている」とします。
- 期間ごとに薬の種類が入れ替わっていても、「続いている」とみます（見本の \`irekawari\`）。
- 行のしるし「${st.sustained}」は、その種類だけで、${M.sustainedWindows}つの期間とも${st.over}だったときに付けます。
  薬が入れ替わったときは、カードには${t('moh_sustained')}と出ますが、行のしるしは「${st.over}」のままです。
- 「${X.medRowMulti}」の行は、どの種類も単独では${st.over}でないときだけ出します。
  続いている状態で、直近の期間が合わせた日数で${st.over}のとき、この行に「${st.sustained}」と付けます。

### 「${X.priorityTitle}」のカード

条件は、ことわりがなければ直近${P}日の記録です。

| カード | 印 | 出る条件 |
|---|---|---|
${row('few_records', `記録のある日が${A.minRecordedDays}日より少ない。ほかのカードも、記録の範囲で出します`)}
${row('pain_missing', `頭痛薬の記録があるのに、痛みの強さが入っていない日が${PM.minDays}日以上`)}
${row('freq_chronic', `頭痛があった日が${F.chronicDays}日以上`)}
${row('moh_criteria', `頭痛があった日が${F.chronicDays}日以上で、薬の日数も「続いている」とき。上のカードと${t('moh_sustained')}のかわりに、この1枚だけを出します`)}
${row('moh_sustained', `薬の日数が「続いている」とき（頭痛は${F.chronicDays}日未満）`)}
${row('moh_over', `どれかの種類、または合わせた日数が「${st.over}」`)}
${row('moh_approach', `どれかの種類、または合わせた日数が「${st.approach}」`)}
${row('severe_long', `痛みが「${painLabel(Math.max(...CONFIG.options.painLevels.map(l => l.value)))}」日が、${SV.minRunDays}日以上続いた。期間の前から続いている分も数えます`)}
${row('freq_prevent', `頭痛が${F.chronicDays}日未満で、薬が「${st.over}」でないとき。頭痛があった日${F.frequentDays}日以上／生活に支障があった日${F.impactDays}日以上／頭痛薬を飲んだ日${M.manyDays}日以上（薬のカードが出ていないときだけ）、のどれか`)}
${row('untreated', `薬の記録がない頭痛の日のうち、痛みが「${painLabel(U.minPain)}」、または支障が「${impactLabel(U.minImpact)}」以上の日が、${U.minDays}日以上。頭痛が${F.chronicDays}日以上のとき、薬のカードが出ているときは、出しません。「頭痛薬を飲んだ日＋この日数」が${U.maxSumDays}日以上で、${t('freq_prevent')}のカードが出ているときも、出しません`)}
${row('effect_poor', `直近${E.lookbackDays}日。薬の名前ごとに数えます。効き目を${E.minRated}回以上記録した薬で、「${effectLabel('good')}」が${E.okDen}回中${E.okNum}回の割合に満たない。薬のカードが出ているときは、はじめの文を替えます。吐き気の記録があるときは、文を1つ足します`)}
${row('late_intake', `痛みが「${painLabel(L.minPain)}」以上だった時間帯の終わり（${slotLabel('am')}は${L.slotEnd.am}、${slotLabel('pm')}は${L.slotEnd.pm}）から${L.gapHours}時間以上あとに、その日はじめての頭痛薬を飲んだ日が、${L.minDays}日以上。時刻のない頭痛薬がある日は数えません。薬のカードが出ているとき、頭痛が${F.chronicDays}日以上のときは、このカードは出しません。${t('effect_poor')}のカードがあるときは、このカードのかわりに、その中に1行で出します。この1行は、薬のカードが出ているときや、頭痛が${F.chronicDays}日以上のときにも出ます。3つの期間のどこかに${tri.label}の記録があれば、文を1つ足します`)}
${row('trend_up', `どちらの期間も${T.minRecorded}日以上の記録があり、頭痛の日が前の${P}日より${T.up}日以上多く、記録した日に対する割合も増えている`)}
${row('aura_note', `前兆の記録が1日以上（頭痛のない日の記録も数えます）。3つの期間のどこかに${tri.label}の記録があれば、飲むタイミングの文を足します`)}

- 「薬のカードが出ているとき」は、薬の日数が「${st.approach}」以上のとき、という意味です。確認リストでは、「薬の日数に注意が出ている」と書いています。

### 「${X.goodTitle}」のカード

| カード | 出る条件 |
|---|---|
| ${t('trend_down')} | どちらの期間も${T.minRecorded}日以上の記録があり、頭痛の日が前の${P}日より${T.down}日以上少なく、記録した日に対する割合も減っている。「${tag.alert}」「${tag.caution}」のカードが出ているときは、文を${q(A.cards.trend_down.tipsCaution[0])}に替えます |
| ${t('effect_good')} | 直近${E.lookbackDays}日。効き目を${E.minRated}回以上記録した薬があり、効きにくい薬がない。薬のカードが出ているときは、はじめに文を1つ足します |
| ${t('no_headache')} | 痛みを記録した日が${A.minRecordedDays}日以上あり、頭痛・頭痛薬・支障・前兆の記録が、どれも1日もない |

### 「${X.patternTitle}」のカード

印は、どれも「${tag.info}」です。

| カード | 出る条件 |
|---|---|
| きっかけ（${CONFIG.options.triggers.filter(x => A.triggerTips[x.id]).map(x => x.label).join('、')}） | 直近${P}日の頭痛のあった日に、同じきっかけを${TR.minCount}日以上選んだ。多い順に${TR.maxCards}つまで |
| ${t('mens')} | 「設定」で生理の欄を表示しているときだけ。直近${MS.lookbackDays}日の、新しい順に最大3回の生理を見ます。${MS.minCycles}回以上の記録があり、そのうち${MS.minHits}回以上で、始まる${MS.daysBefore}日前から${MS.daysAfterStart + 1}日目までに頭痛が重なり、偶然とは考えにくい（確率${pct(MS.alpha)}以下）とき。前の始まりから${MS.minCycleDays}日たっていない出血は、別の回に数えません |
| ${t('weekend')} | 直近${W.lookbackDays}日。土日の頭痛の割合が平日の${W.ratio}倍以上で、偶然とは考えにくい（確率${pct(W.alpha)}以下）。土日の記録${W.minWeekendRecorded}日以上、平日の記録${W.minWeekdayRecorded}日以上、土日の頭痛${W.minWeekendHeadache}日以上のとき |
| ${t('morning')} | 直近${MO.lookbackDays}日。新しく始まった頭痛の日（前の日の夜から続く日は除きます）のうち、${slotLabel('am')}から痛みのあった日が${MO.minDays}日以上あり、${pct(MO.ratio)}以上${MO.alpha != null && MO.baseRate != null ? 'で、偶然とは考えにくい（午前から始まる割合を、もともと' + pct(MO.baseRate) + 'とみて、確率' + pct(MO.alpha) + '以下）とき' : ''} |
| ${t('attack_migraine_like')} | 吐き気・光・音・前兆のどれかがある頭痛の日、またはズキズキして「${painLabel(AT.throbMinPain)}」以上の日が、${AT.minDays}日以上 |
| ${t('attack_tension_like')} | 締めつけられる・重い痛みで、上の症状がなく、「${painLabel(AT.tightMaxPain)}」までの日が、${AT.minDays}日以上 |

## 見本の例（${EX.list.length}件）

\`…/plus/?demo=＜見本のid＞#advice\` で開けます。テストでも、この${EX.list.length}件で「出るはずのアドバイス」を確認しています。

| 見本のid | 内容 | 出るアドバイス |
|---|---|---|
${exRows}

## 基準と文面を直す場所

すべて \`plus/index.html\` の先頭、\`const CONFIG = {\` の中の \`advice:\` にあります。
注意書き（\`notices\`）、保存場所の名前（\`app\`）、タブの名前など（\`text\`）、薬のボタン（\`options\`）は、\`advice:\` の外にあります。

| 場所（CONFIG.advice 内） | 内容 |
|---|---|
| \`periodDays\` / \`minRecordedDays\` | 期間の長さ、記録が少ないとみる日数 |
| \`medClasses\` / \`unknownClass\` | 薬の種類分けの言葉（\`keywords\`）、種類ごとの目安の日数（\`limitDays\`、\`cautionDays\`）、表にそえる説明（\`tableNote\`） |
| \`medTableAlways\` | 0日でも表に出す種類 |
| \`nameSeparators\` / \`nameJoinWords\` | 1つの名前に2つの薬を書いたときの、区切りの文字 |
| \`moh\` | 合わせた日数の目安、「続いている」とみる期間の数、予防の相談を出す薬の日数 |
| \`untreated\` / \`severe\` / \`painMissing\` | 薬の記録がないつらい日、強い頭痛が続いた日、痛みの強さが入っていない日 |
| \`effect\` / \`late\` | 効き目、飲むタイミング |
| \`frequency\` / \`trend\` | 頭痛の日数、前の期間とのくらべ |
| \`trigger\` / \`mens\` / \`weekend\` / \`morning\` / \`attack\` | きっかけ、生理、土日、朝、痛み方 |
| \`text\` | 画面の見出し、ラベル、表のしるし（\`medStateTags\`）、カードの印（\`levelTags\`） |
| \`cards\` | カードごとの見出し（\`title\`）、記録の数字の文（\`fact\`）、できること（\`tips\`） |
| \`triggerTips\` | きっかけごとの「できること」 |
| \`medBasics\` / \`medNew\` / \`basics\` / \`about\` | いつも表示する説明 |

- 文字は \`"\` で囲み、行末の \`,\` を消さないでください。
- 文中の \`{n}\` \`{period}\` などは、記録から計算した数字に置き換わります。消さないでください。
- 次の数字は、\`0\` にすると、その条件を使いません。カードやお知らせを出したくないときに使えます。
  \`cautionDays\`、\`moh.multiCautionDays\`、\`moh.manyDays\`、\`frequency.frequentDays\`、\`frequency.impactDays\`、\`untreated.minDays\`、\`severe.minRunDays\`、\`painMissing.minDays\`、\`late.minDays\`、\`trigger.minCount\`、\`morning.minDays\`、\`attack.minDays\`
  生理のカードと土日のカードは、\`mens.alpha\`、\`weekend.alpha\` を \`0\` にすると、出なくなります（朝のカードは、\`morning.minDays\` か \`morning.alpha\`）。
- 上にあげていない数字は、\`0\` にすると、ちがう動きになるものがあります。
  たとえば \`frequency.chronicDays\` を \`0\` にすると、頭痛の記録がなくても${t('freq_chronic')}が出ます。
  \`limitDays\` の \`0\` は、「その種類だけの目安なし」の意味です。\`countTowardMoh: true\` のままだと、合わせた日数には入ります。
  ゲパントと同じ扱いにするときは、\`limitDays: 0\`、\`cautionDays: 0\`、\`countTowardMoh: false\` の3つをそろえてください。\`text.mohMultiNote\` の文にも、その種類の名前を足してください（合わせた日数の行やカードが出ていて、合わせた日数に入れない頭痛薬の記録があると、どの種類のときにも、この同じ文が出ます）。
  ラスミジタン（\`ditan\`）は、いま、この扱いです。トリプタンと同じ枠で数えるように戻すときは、\`limitDays: 10\`、\`cautionDays: 8\`、\`countTowardMoh: true\` にして、その行の \`tableNote\` と \`medNew.items\`、\`text.mohMultiNote\` の文も、合わせて直してください。
  \`untreated.maxSumDays\` は、\`0\` にしないでください。この条件をやめるときは、\`periodDays\` より大きい数（たとえば \`31\`）にします。
- \`frequency.frequentDays\`、\`frequency.impactDays\`、\`moh.manyDays\` を \`0\` にしたり、大きくしたりすると、${t('freq_prevent')}のカードが出ない方が増えます。
  その方には、${t('untreated')}のカードが出ることがあります。
- \`periodDays\` は、1以上の整数にしてください。それ以外の値にすると、アドバイスは計算されず、${q(X.errorNote)}と出ます。
- 数字や文を変えたら、下のテストを実行してください。テストの多くは、設定の数字に合わせて確認します。
- ただし、「見本の例」と一部の確認は、初期値の数字のときの結果と見くらべます。
  見本の「出るはずのアドバイス」は、\`plus/index.html\` の見本の例（\`advice-examples\` のブロック）の \`expect\` に書いてあります。
  数字を変えて、見本に出るアドバイスが変わると、設定どおりに動いていても、テストに不一致が出ます。\`0\` にしてカードを止めたときも、同じです。
  そのときは、不一致の内容を読み、変えた数字のとおりの結果になっているかを確かめてください。
  そのうえで、見本の \`expect\`、題と説明（\`title\`、\`note\`）、この説明の「見本の例」の表を、合わせて直してください。
- この説明と確認リストの数字は、変える前の設定から入れたものです。設定を変えたときは、説明の数字も直す必要があります。

## 記録データについて

- 記録は、もとのアプリと同じ場所（\`localStorage\` のキー \`${CONFIG.app.storageKey}\`）に保存します。サーバーには何も送りません。アドバイスの計算も、すべて端末の中で行います。
- 同じブラウザで開けば、もとのアプリとこの写しで、同じ記録が見えます。記録の形は変えていません。片方ずつ開いて使うかぎり、行き来しても、同じ記録を使えます。2つを同時に開いたままにすると、記録が消えることがあります（下の「知っておいていただきたい点」）。
- そのため、この写しの「設定」で「${CONFIG.text.dangerTitle}」を押すと、もとのアプリの記録も消えます。画面にも、そう書いています。
- この写しは、ほかのタブや、もとのアプリで記録が変わったとき、最新の記録を読み直します（古い画面のまま上書きしないためです）。もとのアプリには、この仕組みはありません。
- iPhone では、ホーム画面に追加したアイコンごとに、記録が別々に保存されます。もとのアプリのアイコンで付けた記録は、この写しのアイコンには出てきません。この動きは、実際のiPhoneでは確かめていません【要確認】。
  もとのアプリの「設定」→「${CONFIG.text.exportFile}」で書き出してから、この写しの「設定」→「読み込み」で移してください。画面の説明にも、そう書いています。

## もとのアプリとちがう点（アドバイス以外）

| 場所 | もとのアプリ | この写し |
|---|---|---|
| タイトル | 頭痛ダイアリー | ${CONFIG.app.title}（「${draft}」の印つき） |
| 印刷する記録表の見出し | 頭痛ダイアリー | ${CONFIG.app.printTitle}（印刷物にはアドバイスが入らないので、同じ名前のままです） |
| 下のタブ | 4つ | 5つ（「${navLabel('advice')}」を追加。5つ入るように、タブの文字の大きさを調整しています） |
| ホーム画面のアイコン | 頭痛ダイアリー | 名前は「${(require('./common.js').html.match(/apple-mobile-web-app-title" content="([^"]*)"/) || [])[1] || ''}」。絵も、この写し用のものです |
| 検索サイトへの指定 | なし | ${hasNoindex ? '出ないようにする指定（`noindex`）あり' : 'なし'} |
| いちばん下の断り書き（\`notices.disclaimer\`）。画面と、印刷する記録表の両方に出ます | ${ORIG.disclaimer} | ${CONFIG.notices.disclaimer} |
| \`notices.preventiveMedNote\` | ${ORIG.preventiveMedNote} | ${CONFIG.notices.preventiveMedNote} |
| \`text.storageWhere\` | ${ORIG.storageWhere} | ${CONFIG.text.storageWhere} |
| \`text.dangerDesc\` | ${ORIG.dangerDesc} | ${CONFIG.text.dangerDesc} |
| ホーム画面に追加する説明 | ― | もとのアプリのアイコンから記録を移す方法を、注意に足しています |
| 記録の読み直し | なし | ほかのタブや、もとのアプリで記録が変わったとき、最新の記録を読み直します |
| 見本（\`?demo\`） | 標準の見本だけ（前の月と今月） | 標準の見本は、約3か月分です。例ごとの見本も選べます（\`?demo=＜見本のid＞\`） |
| 版の番号（「設定」のいちばん下） | ${ORIG_VERSION} | ${CONFIG.app.version} |
| オフライン用の保存（\`sw.js\`） | \`headache-diary-\` で始まる名前 | \`headache-diary-plus-\` で始まる名前（もとのアプリの分にはさわりません） |

- 「${navLabel('month')}」「${navLabel('doctor')}」の「頭痛薬を飲んだ日数」は、もとのアプリと同じ数え方です（薬の記録が1件でもある日）。
  アドバイス画面の「${X.sumMed}」は、${cls('kampo').label}・${cls('antiemetic').label}・${cls('prevent').label}だけの日を数えません。数える期間も、暦の月と直近${P}日でちがいます。そのため、2つの数字がちがうことがあります。
  アドバイス画面の「${X.aboutTitle}」にも、そう書いています。

## テスト

\`\`\`bash
node plus/tests/advice.test.js
\`\`\`

- \`plus/index.html\` の中の「設定」「アドバイスの計算」「見本の例」の3つのブロックだけを読み込んで実行します。ブラウザは使いません。Node.js が必要です。
- 終わりに「合計 ○件、不一致 0件」と出れば、テストで確かめている範囲では、設定どおりに表示されています。
${RESULTS.tests ? '- 最後に実行したときの結果：' + RESULTS.tests + '\n' : ''}
テストで確かめている内容は、次のとおりです。

- **別の計算との突き合わせ**　期待する結果は、テストの中で、設定の数字から別の書き方で計算しています。日付の計算も、アプリとは別の書き方です。設定の数字を変えても、その数字に合わせて確認します（「見本の例」など、初期値の結果と見くらべる確認は別です）。
- **総当たり**　薬の日数と前の2つの期間、2種類の薬の組み合わせ、薬の種類の入れ替わり、頭痛と支障の日数、薬の記録がないつらい日、効き目の回数、飲んだ時刻、きっかけ、生理、土日と平日、午前から始まる頭痛、強い頭痛が続いた日などを、順に試します。
- **偏りの確率の計算**　生理・土日・朝のカードで使う確率の計算を、別の書き方の計算と突き合わせます。
- **でたらめな記録**　でたらめに作った記録でも、別の計算と結果がすべて合うこと、こわれないことを確認します。
- **設定を一時的に変えた確認**　基準の数字や文を一時的に書き換えて、表示がそれについてくることを確認します。
- **見本の例**　${EX.list.length}件の見本で、出るはずのアドバイスが出ることを、日付を変えて確認します。
- **確認用の表示**　「${X.reviewToggleOn}」に出る例の数字が、設定の基準と合っていることを確認します。
- **文面**　1文の長さ、置き換えの文字（\`{n}\` など）が正しいかを確認します。
- **形のくずれた記録**　そのような記録でも、こわれないことを確認します。
- 最後に、時刻の決まり（日本、夏時間のある地域）を変えて、同じテストをもう一度実行します。

確認用の指定があります。必要なときだけ使います。

| 指定 | 意味 |
|---|---|
| \`FUZZ_N=数\` | でたらめな記録の件数（指定しないときは3000） |
| \`HD_NO_TZ=1\` | 時刻の決まりを変えた実行をしません（早く終わります） |
| \`HD_BAIL=1\` | 最初の不一致で止めます |
| \`HD_HTML=ファイル\` | 読み込むファイルを変えます（指定しないときは \`plus/index.html\`） |

\`\`\`bash
FUZZ_N=300 HD_NO_TZ=1 node plus/tests/advice.test.js
\`\`\`

- テストに抜けがないかを探す検査も、作るときに行いました。アドバイスの計算をわざと1か所ずつこわして、テストが気づくかを確かめる方法です。ふだんのテストには入っていません。
${RESULTS.mutation ? '- その検査の結果：' + RESULTS.mutation + '\n' : ''}
## ファイル構成

| ファイル | 役割 |
|---|---|
| \`plus/index.html\` | 本体。もとの \`index.html\` に、アドバイスの設定・計算・見本の例・画面を足したもの |
| \`plus/sw.js\` / \`plus/manifest.json\` | オフライン対応と、ホーム画面に追加したときの名前・アイコン |
| \`plus/logo.png\` / \`plus/chara-*.jpg\` | もとのアプリと同じ画像（写し） |
| \`plus/icon*\` | この写し用のアイコン |
| \`plus/tests/advice.test.js\` | アドバイスの表示ルールのテスト |
| \`plus/CHECKLIST.md\` | 患者さんに案内する前に、医師が確認する点 |
| \`plus/CHECKLIST_根拠.md\` | 基準と文面の根拠 |
| \`plus/README.md\` | この説明 |

## 公開のしかた

下書き版のまま、公開のURLで見られるようにする手順です。

1. 作業ブランチを \`main\` に入れる。GitHub の画面で、プルリクエストを作り、「Merge pull request」を押します
2. 数分待つと、\`https://ftzhc.github.io/headache-diary/plus/\` に反映されます
3. もとのアプリ（\`https://ftzhc.github.io/headache-diary/\`）は、そのままです

- 下書き版のあいだは、「${draft}」の印と、検索サイトに出ないようにする指定が付いたままです。
- ただし、URLを知っていれば、だれでも開けます。患者さんに案内するのは、[\`CHECKLIST.md\`](CHECKLIST.md) の確認が済んでからにしてください。

## 正式版にするとき（下書きの印を外す）

1. [\`CHECKLIST.md\`](CHECKLIST.md) の項目を確認し、必要なところを直す
2. テストを実行する
3. 下書きの印を外す。直す場所は、次のとおりです
   - \`plus/index.html\` の \`CONFIG.app.draftLabel\` を \`""\` にする（タイトルの横の印が消えます）
   - \`plus/index.html\` の \`<title>\`（いまは「${titleTag}」）と \`<meta name="description">\` から、「（下書き版）」を消す
   - \`plus/index.html\` の \`<meta name="robots" content="noindex">\` の行を消す（検索サイトに出てもよい場合）
   - \`plus/manifest.json\` の \`name\` から、「（下書き版）」を消す
   - \`CONFIG.app.version\`（いまは \`${CONFIG.app.version}\`）から、\`-draft\` を取る
${draftNotes.length ? '   - 見本の例のうち、' + draftNotes.map(e => '`' + e.id + '`').join('と') + 'の説明（`note`）から、「（院長の確認が必要な点です）」を消す（見本の画面に出る文です）\n' : ''}   - この説明（\`README.md\`）の題と、はじめにある下書き版の説明も、合わせて直す
4. \`main\` に入れる

- \`plus/sw.js\` は、いつも新しいページを取りに行く作りです。印を外すだけなら、変えなくてかまいません。

## もとのアプリと入れ替えるとき

もとのアプリと入れ替えるか、2つを並べて使うかは、あとで決められます。
この写しをリポジトリ直下に置いて、もとのアプリのかわりにするときは、次の文を直してください。「もとの「頭痛ダイアリー」」という言葉が、合わなくなるためです。

| 場所（CONFIG 内） | いまの文 | 直し方 |
|---|---|---|
${refRows}

- \`sw.js\` の保存分の名前（\`headache-diary-plus-\`）、\`manifest.json\`、アイコンも、置き場所に合わせて見直してください。
- アイコンの名前（いまは「${iconName}」）を変えるときは、\`plus/index.html\` の \`<meta name="apple-mobile-web-app-title">\` と、「ホーム画面に追加する方法」の手順の文（\`text.help.iphoneSteps\`）も、同じ名前に直してください。
  タイトル（\`CONFIG.app.title\` と \`<title>\`）をどうするかも、合わせて決めてください。
- 入れ替えたあとの、ホーム画面のアイコンと記録の関係は、実機で確かめていません【要確認】。

## 知っておいていただきたい点

- もとのアプリの \`sw.js\`（オフライン用の仕組み）は、そのブラウザではじめて開いたときと、新しい版に切り替わるときに、同じサイトにある自分以外の保存分も消す作りです。
  この写しの保存分が消えることがありますが、次に電波のある場所で開けば、取り直します。記録（\`localStorage\`）は消えません。
  もとのアプリを変えない約束のため、もとのアプリの側は直していません。
- もとのアプリは、ほかのタブで変わった記録を読み直しません。
  もとのアプリとこの写しを、同じブラウザで同時に開いたまま、もとのアプリで記録すると、そのあいだにこの写しで付けた記録が消えることがあります。
  どちらか一方だけを開いて使えば、この問題は起こりません。これも、もとのアプリを変えない約束のため、直していません。
- このアドバイスは、記録を決まった基準にあてはめて表示するものです。診断はしません。
`;
fs.writeFileSync(OUT + 'README.md', md);
console.log('README.md', md.length, 'chars →', OUT + 'README.md');
/* 点検：こわれた文字と、古い言い方が残っていないか（「増えています」は、頭痛の日数のカードの見出しだけに使う） */
const badR = [];
['undefined', 'NaN', '[object Object]', '判定', '増えてきています'].forEach(w => { if (md.indexOf(w) >= 0) badR.push('「' + w + '」'); });
if (md.split(titleOf('trend_up')).join('').indexOf('増えています') >= 0) badR.push('「増えています」（頭痛の日数のカードの見出し以外）');
if (badR.length) { console.log('× 点検で見つかったもの（README.md）:', badR.join(' / ')); process.exitCode = 1; }
require('./common.js').warnIfChanged();
if (!refs.length) console.log('注意：設定の中に「もとの「頭痛ダイアリー」」と書いた文が見つかりません（入れ替えの表が空です）');
