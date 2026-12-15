#!/usr/bin/env python3
"""Static check of the Korean and English game text: one word per thing.

The game calls them 몬스터 (never 괴물/빌런/보스 for city monsters), the dash is 대시, parts are 부품,
the dash meter is 게이지 (no "BP"), a ride's move is 기술, and Echo and the UI speak in 해요체
(no 합니다체). Scans the string literals of src/ (not comments) and the voice subtitles.
Usage: text_terms.py   (exit code 1 when something is found)"""
import glob, json, os, re, sys

ROOT = os.path.join(os.path.dirname(__file__), '..', '..')
BANNED = [
    (r'괴물', '몬스터'), (r'빌런', '몬스터'), (r'대쉬', '대시'), (r'파츠', '부품'), (r'스킬', '기술'),
    (r'붉은 (원|선)', '빨간'), (r'최고기록', '최고 기록'), (r'\bBP\b', '게이지 / gauge'), (r'BOOST PT', 'gauge'),
    (r'[Vv]illain|VILLAIN', 'monster'), (r'TIME OVER', 'TIME UP'),
    (r'(습니다|습니까|합니다|입니다|됩니다|갑시다)(?![가-힣])', '해요체'),
    (r'—', 'no em dash in game text'),
]
ALLOW = [r'감사합니다',           # the ending's thank-you
         r'The villain changes pace']   # transcript of a recorded caster clip
found = []


def check(where, text):
    for pat, want in BANNED:
        for m in re.finditer(pat, text):
            ctx = text[max(0, m.start() - 18):m.end() + 18]
            if any(re.search(a, ctx) for a in ALLOW):
                continue
            found.append(f'{where}: "{ctx.strip()}"  ->  {want}')


for f in sorted(glob.glob(os.path.join(ROOT, 'src', '0[1-6]*'))):
    if '01b_' in f:
        continue
    for i, line in enumerate(open(f, encoding='utf-8'), 1):
        if line.lstrip().startswith(('//', '*', '<!--')):
            continue
        code = re.sub(r'\s//\s.*$', '', line)
        for m in re.finditer(r"""(['"`])((?:(?!\1)[^\\]|\\.)*)\1""", code):
            s = m.group(2)
            if re.search(r'[가-힣]', s) or re.search(r'BP\b|BOOST PT|illain|VILLAIN|TIME OVER', s):
                check(f'{os.path.basename(f)}:{i}', s)
        if f.endswith('.html'):
            for m in re.finditer(r'>([^<>]*[가-힣A-Za-z][^<>]*)<', code):
                check(f'{os.path.basename(f)}:{i}', m.group(1))

man = json.load(open(os.path.join(ROOT, 'assets', 'voice', 'manifest.json'), encoding='utf-8'))
for k, v in man.items():
    if isinstance(v, list):
        for j, e in enumerate(v):
            if isinstance(e, dict) and e.get('ko'):
                # narration and the Titan speak in their own register; only the words are checked there
                narr = k.startswith('story_') or k in ('title', 'duel_start', 'duel_phase2', 'duel_phase3', 'tour_5', 'tour_9', 'tour_14')
                before = len(found)
                check(f'voice {k}[{j}]', e['ko'])
                if narr:
                    found[before:] = [x for x in found[before:] if '해요체' not in x]

print(json.dumps({'checks': {'terms_consistent': not found}, 'found': found[:60]}, ensure_ascii=False, indent=1))
sys.exit(1 if found else 0)
