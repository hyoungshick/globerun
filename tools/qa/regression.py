"""Run browser QA serially against a fresh local server and require explicit results."""
import argparse
import json
import os
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import sys
import tempfile
import threading
import time

QA = Path(__file__).resolve().parent
ROOT = QA.parents[1]
SUITES = ('touch_browser', 'sweep_fixes', 'review_fixes3', 'campaign',
          'race_drive', 'state_flow', 'full_sweep')


class LocalFiles(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def assess(log, code):
    if code is None or (code and 'TimeoutError:' in log):
        return {'status': 'timeout'}
    if code:
        return {'status': 'error', 'exit': code}
    for line in reversed(log.splitlines()):
        try:
            report = json.loads(line)
        except ValueError:
            continue
        if not isinstance(report, dict) or 'checks' not in report:
            continue
        checks, errors = report['checks'], report.get('errors')
        if not isinstance(checks, dict) or not checks or not isinstance(errors, list):
            break
        bad = [key for key, result in checks.items() if result is not True]
        status = 'incomplete' if 'clip checks skipped' in log else 'pass'
        return dict(status='fail' if bad or errors else status, checks=len(checks),
                    failed=bad, errors=errors)
    return {'status': 'missing-report'}


def run(suite, out, url, timeout):
    folder = out / suite
    folder.mkdir()
    args = [sys.executable, '-u', str(QA / (suite + '.py'))]
    if suite == 'full_sweep':
        args.extend(['phone', str(folder)])
    elif suite in ('state_flow', 'race_drive', 'campaign'):
        args.append(str(folder))
    start = time.monotonic()
    log = folder / 'run.log'
    with log.open('w') as stream:
        try:
            code = subprocess.run(args, cwd=ROOT, env=dict(os.environ, GLOBERUN_URL=url),
                                  stdout=stream, stderr=subprocess.STDOUT, timeout=timeout).returncode
        except subprocess.TimeoutExpired:
            code = None
    result = assess(log.read_text(errors='replace'), code)
    result['seconds'] = round(time.monotonic() - start, 1)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--suite', choices=SUITES, action='append')
    parser.add_argument('--timeout', type=int, default=900, help='seconds per suite')
    options = parser.parse_args()
    if options.timeout <= 0:
        parser.error('timeout must be positive')
    out = Path(tempfile.mkdtemp(prefix='globerun-qa-'))
    print(out, flush=True)
    results = {s: {'status': 'pending'} for s in options.suite or SUITES}
    summary = out / 'results.json'
    summary.write_text(json.dumps(results, indent=2))
    with ThreadingHTTPServer(('127.0.0.1', 0), partial(LocalFiles, directory=str(ROOT))) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            url = f'http://127.0.0.1:{server.server_port}/index.html'
            for suite in results:
                results[suite] = run(suite, out, url, options.timeout)
                summary.write_text(json.dumps(results, indent=2))
                print(suite, results[suite], flush=True)
        finally:
            server.shutdown()
    return int(any(result['status'] != 'pass' for result in results.values()))


if __name__ == '__main__':
    sys.exit(main())
