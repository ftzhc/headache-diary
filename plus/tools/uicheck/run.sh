#!/bin/sh
# 画面の点検を、4つまとめて実行する。
# 使い方: sh plus/tools/uicheck/run.sh [ポート番号] [画像などの出力先]
# 出力先を書かないときは、一時フォルダの hd-uicheck に出す（リポジトリの中には出さない）。
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../../.." && pwd)
PORT=${1:-8770}
OUT=${2:-${TMPDIR:-/tmp}/hd-uicheck}
mkdir -p "$OUT"
rc=0
for name in layout flow behavior contrast; do
  echo "===== $name ====="
  python3 "$HERE/serve.py" "$ROOT" "$PORT" env HD_ORIGIN="http://127.0.0.1:$PORT" NO_PROXY=127.0.0.1 no_proxy=127.0.0.1 node "$HERE/$name.js" "$OUT" || rc=1
done
echo "出力先: $OUT"
exit $rc
