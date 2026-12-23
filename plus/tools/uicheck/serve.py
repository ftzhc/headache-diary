# -*- coding: utf-8 -*-
"""一時的な確認用サーバーを立てて、コマンドを1つ実行し、終わったらサーバーを止める。
使い方: python3 serve.py <公開するフォルダ> <ポート> <コマンド...>"""
import subprocess, sys, time, socket
d, port, cmd = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
srv = subprocess.Popen([sys.executable, '-I', '-m', 'http.server', str(port), '--bind', '127.0.0.1', '--directory', d], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        try:
            socket.create_connection(('127.0.0.1', port), timeout=0.2).close(); break
        except OSError:
            time.sleep(0.1)
    rc = subprocess.call(cmd)
finally:
    srv.terminate()
    try: srv.wait(timeout=5)
    except Exception: srv.kill()
sys.exit(rc)
