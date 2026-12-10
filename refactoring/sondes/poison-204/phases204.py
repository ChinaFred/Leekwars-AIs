"""Fiche 204 : somme, par phase de la ligne « [Book] ops: » (prepare, et par niveau : cand, retreat, support, rest), des tours de poireau aux
appels identiques et sans poison lu, côtés B et N. python3 -I phases204.py <banc.jsonl>"""
import json, re, sys, collections
acc = {'B': collections.Counter(), 'N': collections.Counter()}
n = 0


def phases(t):
    out = collections.Counter()
    for l in t['search']:
        if l.startswith('[Book] ops:'):
            m = re.search(r'prepare (\d+)', l)
            if m: out['prepare'] += int(m.group(1))
            for lvl, body in re.findall(r' (\d):\d+n/\d+ \(([^)]*)\)', l):
                for name, v in re.findall(r'(\w+) (\d+)', body):
                    out[name] += int(v)
    out['total'] = t['ops']
    return out


for line in open(sys.argv[1]):
    u = json.loads(line)
    sb, sn = u['sides'].get('B'), u['sides'].get('N')
    if not sb or not sn or 'turns' not in sb or 'turns' not in sn: continue
    nt = {(t['entity'], t['round']): t for t in sn['turns'] if not t['bulb']}
    for b in sb['turns']:
        if b['bulb'] or b['ops'] is None: continue
        t = nt.get((b['entity'], b['round']))
        if t is None or t['ops'] is None: continue
        cb, cn = b.get('chosen') or '', t.get('chosen') or ''
        if ' poison ' in cb or ' poison ' in cn or 'antidote' in cb or 'antidote' in cn or 'cleanse' in cb or b['calls'] != t['calls']: continue
        n += 1
        acc['B'].update(phases(b)); acc['N'].update(phases(t))
print('tours', n)
for k in sorted(set(acc['B']) | set(acc['N'])):
    b, m = acc['B'][k], acc['N'][k]
    print(f"{k:10s} B {b / max(n, 1):12.0f} N {m / max(n, 1):12.0f} écart/tour {(m - b) / max(n, 1):9.0f} ({100 * (m / max(b, 1) - 1):+.2f} %)")
