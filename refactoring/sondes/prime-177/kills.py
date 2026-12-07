"""Tours où un côté perd ou gagne une mise à mort, et tours changés fidèles avec le choix réel du combat : python3 kills.py out/v33.jsonl..."""
import json, re, sys
STEP = re.compile(r'\[(\d+>\d+) (.*?) dmg ([\d.]+) .*?s (-?[\d.]+)( won)?( kills)?(?: lethal ([\d.]+))?\]')
def first(line):
    m = STEP.search(line or '')
    return None if m is None else dict(cells=m.group(1), body=m.group(2)[:60], dmg=float(m.group(3)), kills=bool(m.group(5) or m.group(6)))
for path in sys.argv[1:]:
    for line in open(path):
        d = json.loads(line)
        if d['kind'] != 'unit' or 'rows' not in d: continue
        ev = sorted([(r['start'], r['sides']) for r in d['rows']] + [(b['start'], b['sides']) for b in d.get('bulbs', [])], key=lambda x: x[0])
        split = next((s for s, sd in ev if sd[0] is None or sd[1] is None or sd[0].get('calls') != sd[1].get('calls')), float('inf'))
        for r in d['rows']:
            a, b = r['sides']
            if a is None or b is None: continue
            fa, fb = first(a.get('chosen')), first(b.get('chosen'))
            if fa is None or fb is None: continue
            changed = a['key'] != b['key'] or a['actions'] != b['actions']
            if not changed: continue
            sample = 'validé ' + ('test' if d['test'] else 'classé') if r['valid'] else ('certain' if r['sure'] else 'incertain')
            if sample == 'incertain': continue
            real = first(r.get('real'))
            same_real = lambda f: real is not None and f['cells'] == real['cells'] and f['body'] == real['body']
            tag = 'fidèle' if r['start'] <= split else 'après div.'
            k = ('kill perdu' if fa['kills'] and not fb['kills'] else 'kill gagné' if fb['kills'] and not fa['kills'] else '')
            print(f"{sample:13s} {tag:10s} {d['fight']}:{r['round']} {d['leek']:13s} B {fa['dmg']:6.1f}{' K' if fa['kills'] else '  '}{' =réel' if same_real(fa) else '      '}"
                  f" | W {fb['dmg']:6.1f}{' K' if fb['kills'] else '  '}{' =réel' if same_real(fb) else '      '} {k}")
