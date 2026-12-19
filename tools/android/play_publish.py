#!/usr/bin/env python3
"""Upload a signed AAB to a Google Play testing track (used by .github/workflows/android-release.yml).

  play_publish.py next-version
      Prints "<next free versionCode> <commit of the track's latest release, or ->".
  play_publish.py upload <app-release.aab> <versionCode> <commit> [<previous commit>]
      Uploads the bundle, makes it the track's release and commits the edit (Play then reviews it).
      The release notes list the pull requests merged since <previous commit>.

Environment:
  PLAY_SERVICE_ACCOUNT_JSON  JSON key of a service account invited in Play Console (required)
  PLAY_PACKAGE               default com.hersoft.globerun
  PLAY_TRACK                 default internal (alpha is the default closed testing track)
  PLAY_RELEASE_STATUS        default completed; draft while the app has never been reviewed
  PLAY_NOTES_LANG            default ko-KR
  PLAY_API_ROOT              default https://androidpublisher.googleapis.com (tests point it elsewhere)

Needs: pip install google-auth requests
"""
import json
import os
import re
import subprocess
import sys

from google.auth.transport.requests import AuthorizedSession
from google.oauth2 import service_account

# The last versionCode uploaded by hand before this script existed. Never go below it.
FLOOR = 200
NOTES_MAX = 500  # Play's limit per language
NAME_RE = re.compile(r'\(([0-9a-f]{7,40})\)\s*$')


def env(name, default):
    return (os.environ.get(name) or default).strip()


PACKAGE = env('PLAY_PACKAGE', 'com.hersoft.globerun')
TRACK = env('PLAY_TRACK', 'internal')
STATUS = env('PLAY_RELEASE_STATUS', 'completed')
NOTES_LANG = env('PLAY_NOTES_LANG', 'ko-KR')
ROOT = env('PLAY_API_ROOT', 'https://androidpublisher.googleapis.com').rstrip('/')
APP = f'{ROOT}/androidpublisher/v3/applications/{PACKAGE}'
UPLOAD_APP = f'{ROOT}/upload/androidpublisher/v3/applications/{PACKAGE}'


def session():
    raw = os.environ.get('PLAY_SERVICE_ACCOUNT_JSON', '')
    if not raw.strip():
        sys.exit('PLAY_SERVICE_ACCOUNT_JSON is not set')
    creds = service_account.Credentials.from_service_account_info(
        json.loads(raw), scopes=['https://www.googleapis.com/auth/androidpublisher'])
    return AuthorizedSession(creds)


def check(r):
    if r.status_code >= 300:
        sys.exit(f'Play API {r.request.method} {r.url.split("?")[0]} -> {r.status_code}: {r.text[:2000]}')
    return r.json() if r.content else {}


def open_edit(s):
    return check(s.post(f'{APP}/edits', json={}, timeout=60))['id']


def next_version():
    s = session()
    edit = open_edit(s)
    try:
        codes = [FLOOR]
        for b in check(s.get(f'{APP}/edits/{edit}/bundles', timeout=60)).get('bundles', []):
            codes.append(int(b['versionCode']))
        for a in check(s.get(f'{APP}/edits/{edit}/apks', timeout=60)).get('apks', []):
            codes.append(int(a['versionCode']))
        last_commit = '-'
        best = -1
        for t in check(s.get(f'{APP}/edits/{edit}/tracks', timeout=60)).get('tracks', []):
            for rel in t.get('releases', []):
                vcs = [int(v) for v in rel.get('versionCodes', [])]
                codes.extend(vcs)
                m = NAME_RE.search(rel.get('name', ''))
                if t.get('track') == TRACK and m and vcs and max(vcs) > best:
                    best, last_commit = max(vcs), m.group(1)
    finally:
        s.delete(f'{APP}/edits/{edit}', timeout=60)
    print(max(codes) + 1, last_commit)


def release_notes(commit, previous):
    """One line per pull request merged into main after `previous` (the last few when unknown)."""
    rng = [f'{previous}..{commit}'] if previous and previous != '-' else ['-n', '8', commit]
    try:
        out = subprocess.run(['git', 'log', '--first-parent', '--format=%s%x1f%b%x1e', *rng],
                             check=True, capture_output=True, text=True).stdout
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ''
    lines = []
    for entry in out.split('\x1e'):
        if not entry.strip():
            continue
        subject, _, body = entry.strip().partition('\x1f')
        title = subject
        if subject.startswith('Merge pull request') or subject.startswith('Merge branch'):
            first = next((l.strip() for l in body.splitlines() if l.strip()), '')
            if not first or subject.startswith('Merge branch'):
                continue
            title = first
        title = re.sub(r'^\[(GEMINI|ASTRA)-BUG\]\s*', '', title)
        lines.append(f'- {title}')
    text = ''
    for line in lines:
        if len(text) + len(line) + 1 > NOTES_MAX - 4:
            text += '- …'
            break
        text += line + '\n'
    return text.strip()


def upload(aab, version_code, commit, previous=None):
    version_code = int(version_code)
    s = session()
    edit = open_edit(s)
    committed = False
    try:
        size = os.path.getsize(aab)
        start = s.post(f'{UPLOAD_APP}/edits/{edit}/bundles', params={'uploadType': 'resumable'},
                       headers={'X-Upload-Content-Type': 'application/octet-stream',
                                'X-Upload-Content-Length': str(size)}, timeout=60)
        check(start)
        location = start.headers.get('Location') or start.headers.get('location')
        if not location:
            sys.exit('Play API did not return an upload location')
        with open(aab, 'rb') as f:
            bundle = check(s.put(location, data=f, timeout=(60, 1800),
                                 headers={'Content-Type': 'application/octet-stream',
                                          'Content-Length': str(size)}))
        got = int(bundle.get('versionCode', -1))
        if got != version_code:
            sys.exit(f'uploaded bundle has versionCode {got}, expected {version_code}')
        release = {'name': f'1.0.{version_code} ({commit[:7]})',
                   'versionCodes': [str(version_code)], 'status': STATUS}
        notes = release_notes(commit, previous)
        if notes:
            release['releaseNotes'] = [{'language': NOTES_LANG, 'text': notes}]
        check(s.put(f'{APP}/edits/{edit}/tracks/{TRACK}',
                    json={'track': TRACK, 'releases': [release]}, timeout=60))
        check(s.post(f'{APP}/edits/{edit}:commit', timeout=120))
        committed = True
        print(f'Uploaded versionCode {version_code} to track "{TRACK}" ({STATUS}).')
        if notes:
            print('Release notes:\n' + notes)
    finally:
        if not committed:
            s.delete(f'{APP}/edits/{edit}', timeout=60)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'next-version' and len(sys.argv) == 2:
        next_version()
    elif cmd == 'upload' and len(sys.argv) in (5, 6):
        upload(*sys.argv[2:])
    else:
        sys.exit(__doc__)
