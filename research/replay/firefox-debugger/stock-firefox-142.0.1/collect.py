import argparse
import functools
import http.server
import json
import time
from pathlib import Path
from urllib.parse import urlsplit


STOCK = Path(__file__).resolve().parent
REPLAY = STOCK.parent
HOST, PORT = '127.0.0.1', 8765
ORIGIN = f'http://{HOST}:{PORT}'


class ReplayHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      '.wasm': 'application/wasm'}

    def __init__(self, *args, queries, output, **kwargs):
        self.queries = queries
        self.output = output
        super().__init__(*args, **kwargs)

    def translate_path(self, path):
        match urlsplit(path).path:
            case '/auto.html':
                return str(STOCK / 'auto.html')
            case '/index.html':
                return str(REPLAY / 'index.html')
        return super().translate_path(path)

    def do_GET(self):
        if self.path != '/queries.json':
            super().do_GET()
            return
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(self.queries)))
        self.end_headers()
        self.wfile.write(self.queries)

    def do_POST(self):
        if self.path != '/result':
            self.send_error(404)
            return
        if self.headers.get('Origin') != ORIGIN:
            self.send_error(403)
            return
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if not 0 < length <= 64 * 1024:
                raise ValueError('Invalid result length')
            data = self.rfile.read(length)
            json.loads(data)
        except ValueError:
            self.send_error(400, 'Expected a JSON replay result')
            return
        path = self.output / f'result-{time.time_ns()}.json'
        with path.open('xb') as result:
            result.write(data)
        self.send_response(204)
        self.end_headers()
        print(f'Saved {path}', flush=True)


def main():
    parser = argparse.ArgumentParser(description='Collect stock Firefox replay results.')
    parser.add_argument('assets', type=Path, help='Directory prepared by prepare.sh')
    parser.add_argument('output', type=Path, help='Directory for new replay results')
    args = parser.parse_args()
    if not (args.assets / 'transformers.js').is_file():
        parser.error('prepare the assets with prepare.sh first')
    args.output.mkdir(parents=True, exist_ok=True)

    query_path = REPLAY.parent.parent / 'queries' / 'queries.jsonl'
    with query_path.open(encoding='utf-8') as source:
        queries = [json.loads(source.readline())['text'] for _ in range(10)]
    handler = functools.partial(ReplayHandler, directory=args.assets,
                                queries=json.dumps(queries).encode(), output=args.output)
    with http.server.ThreadingHTTPServer((HOST, PORT), handler) as server:
        print(f'{ORIGIN}/auto.html', flush=True)
        server.serve_forever()


if __name__ == '__main__':
    main()
