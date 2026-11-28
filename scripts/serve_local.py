"""Loopback-only static preview. Never serves the repository or research data."""
import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]


class PreviewHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, tests=False, base_path='', **kwargs):
        self.tests = tests
        self.base_path = base_path.rstrip('/')
        super().__init__(*args, **kwargs)

    def translate_path(self, path):
        decoded = unquote(urlsplit(path).path)
        prefix = getattr(self, 'base_path', '')
        if prefix and (decoded == prefix or decoded.startswith(prefix + '/')):
            decoded = decoded[len(prefix):] or '/'
        base = ROOT / 'app'
        if decoded.startswith('/__tests__/') and self.tests:
            base = ROOT / 'tests'
            decoded = decoded[len('/__tests__'):]
        elif decoded.startswith('/app/') and self.tests:
            decoded = decoded[len('/app'):]
        parts = decoded.strip('/').split('/')
        if any(p in ('.', '..') or p.startswith('.') or ':' in p or '\\' in p for p in parts if p):
            return str(ROOT / '__not_served__')
        candidate = base.joinpath(*parts).resolve()
        try:
            candidate.relative_to(base.resolve())
        except ValueError:
            return str(ROOT / '__not_served__')
        return str(candidate)

    def list_directory(self, path):
        self.send_error(404)
        return None

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def guess_type(self, path):
        if path.endswith(('.js', '.mjs')):
            return 'text/javascript'
        return super().guess_type(path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--port', type=int, default=8000)
    parser.add_argument('--tests', action='store_true')
    parser.add_argument('--base-path', default='', help='Optional Pages-style prefix, e.g. /gbl-trainer')
    args = parser.parse_args()
    if args.base_path and (not args.base_path.startswith('/') or any(c in args.base_path for c in '.\\?#:')):
        parser.error('base-path must be a plain absolute URL path')
    server = ThreadingHTTPServer(('127.0.0.1', args.port), partial(PreviewHandler, tests=args.tests, base_path=args.base_path))
    print('Local preview: http://127.0.0.1:{}{}/'.format(args.port, args.base_path.rstrip('/')), flush=True)
    if args.tests:
        print('Browser tests: http://127.0.0.1:{}/__tests__/phase3.html'.format(args.port), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
