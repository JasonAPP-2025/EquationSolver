#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""局域网静态服务器（禁用浏览器缓存）。

python -m http.server 只发送 Last-Modified、不发送 Cache-Control，
Safari 会对 js/css 做启发式缓存：HTML 已更新、模块却还是旧版，
表现为「新页签有界面、点按键没功能」。本脚本给所有响应加
Cache-Control: no-store，保证 iPad 每次拿到的都是磁盘上的最新文件。

用法: python serve.py [端口]   默认 8080，监听 0.0.0.0
"""
import http.server
import os
import sys

DEFAULT_PORT = 8080


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    # 补齐移动端 Safari 需要的 MIME（特别是 ES Module 的 .js）
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.html': 'text/html; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.js': 'text/javascript; charset=utf-8',
        '.mjs': 'text/javascript; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.webmanifest': 'application/manifest+json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.ico': 'image/x-icon',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):
        sys.stderr.write('[serve] %s - %s\n' % (self.address_string(), fmt % args))


def main():
    port = DEFAULT_PORT
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            print('端口必须是数字，例如: python serve.py 8080')
            return 1
    root = os.path.dirname(os.path.abspath(__file__))
    os.chdir(root)
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    with http.server.ThreadingHTTPServer(('0.0.0.0', port), NoCacheHandler) as httpd:
        print('Serving %s on http://0.0.0.0:%d/ (Cache-Control: no-store)' % (root, port))
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print('\nStopped.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
