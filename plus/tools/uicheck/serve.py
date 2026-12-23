# -*- coding: utf-8 -*-
"""一時的な確認用サーバーを立てて、コマンドを1つ実行し、終わったらサーバーを止める。
使い方: python3 serve.py <公開するフォルダ> <ポート> <コマンド...>
ポートがすでに使われているときは、何も実行せずに、失敗で終わる（別のサーバーの中身を調べてしまわないため）。"""
import signal, socket, subprocess, sys, time
d, port, cmd = sys.argv[1], int(sys.argv[2]), sys.argv[3:]

def is_open():
    try:
        socket.create_connection(('127.0.0.1', port), timeout=0.2).close(); return True
    except OSError:
        return False

if is_open():
    sys.stderr.write('ポート %d は、すでに使われています。別の番号を指定してください。\n' % port); sys.exit(2)
signal.signal(signal.SIGTERM, lambda *a: sys.exit(143))
srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', d], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        if is_open() or srv.poll() is not None: break
        time.sleep(0.1)
    if srv.poll() is not None or not is_open():
        sys.stderr.write('確認用のサーバーを、ポート %d で始められませんでした。\n' % port); sys.exit(2)
    rc = subprocess.call(cmd)
finally:
    if srv.poll() is None:
        srv.terminate()
        try: srv.wait(timeout=5)
        except Exception: srv.kill()
sys.exit(rc)
