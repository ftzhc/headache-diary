#!/bin/sh
# 画面の点検を、4つまとめて実行する。
# 使い方: sh plus/tools/uicheck/run.sh [ポート番号] [画像などの出力先]
# 出力先を書かないときは、一時フォルダの hd-uicheck に出す（リポジトリの中には出さない）。
# 4つとも合っていれば、最後に「結果: すべてOK」と出て、終了の番号は 0。1つでも合わなければ 1。
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
PORT=${1:-8770}
OUT=${2:-${TMPDIR:-/tmp}/hd-uicheck}
mkdir -p "$OUT"
# Playwright をさがす。見つからなければ、全体に入れてある場所（npm root -g）も見る。
if ! (cd "$HERE" && node -e "require('playwright')") 2>/dev/null; then
  NODE_PATH="${NODE_PATH:+$NODE_PATH:}$(npm root -g 2>/dev/null)"; export NODE_PATH
  if ! (cd "$HERE" && node -e "require('playwright')") 2>/dev/null; then
    echo "Playwright が見つかりません。リポジトリの外に入れてから、もう一度実行してください（例: npm install -g playwright）。"
    exit 2
  fi
fi
rc=0
for name in layout flow behavior contrast; do
  echo "===== $name ====="
  python3 "$HERE/serve.py" "$ROOT" "$PORT" env HD_ORIGIN="http://127.0.0.1:$PORT" NO_PROXY=127.0.0.1 no_proxy=127.0.0.1 node "$HERE/$name.js" "$OUT" || { rc=1; echo "（$name は、合いませんでした）"; }
done
echo "出力先: $OUT"
if [ $rc -eq 0 ]; then echo "結果: すべてOK"; else echo "結果: 合わない所があります。上の「NG」「ERRORS」「FAILED」の行を見てください。"; fi
exit $rc
