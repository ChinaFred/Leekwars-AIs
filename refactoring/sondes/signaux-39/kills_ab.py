"""Mises à mort prévues et lancers sur poireaux, paires A/B d'un même dossier : python3 -I kills_ab.py <out>"""
import json, glob, os, re, sys, collections
sys.path.insert(0, os.path.dirname(__file__))
CH = re.compile(r"^\[Book\] chosen: \[\S+ .*? dmg ([0-9.]+)")
def walk(t):
    pos = dict(t['positions']); out = []
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None: pos[call[5:]] = pos.pop(here)
            continue
        if '@' in call: out.append((call.split('@')[0], pos.get(call.split('@', 1)[1])))
    return out
def dmg(t):
    for l in reversed(t['lines']):
        m = CH.match(l)
        if m: return float(m.group(1))
    return 0.0
def kills(t):
    d = dmg(t); return {(e['id'], e['summon'], e['life']) for _, e in walk(t) if e and e['team'] != t['team'] and e['life'] <= d}
def leekshots(t): return [n for n, e in walk(t) if e and e['team'] != t['team'] and not e['summon']]
S = collections.Counter()
for a in sorted(glob.glob(f'{sys.argv[1]}/*-A.json')):
    b = a[:-6] + 'B.json'
    A = {(t['start'], t['entity']): t for t in json.load(open(a)).get('turns', [])}
    B = {(t['start'], t['entity']): t for t in json.load(open(b)).get('turns', [])}
    for k, ta in A.items():
        tb = B.get(k)
        if tb is None or ta['error'] or tb['error']: continue
        who = 'bulbe' if ta['bulb'] else 'poireau'
        ka, kb = kills(ta), kills(tb)
        S[f'{who} tués A'] += len(ka); S[f'{who} tués B'] += len(kb)
        if ka - kb: print('PERDUE', os.path.basename(a)[:-7], f"T{ta['round']}", who, sorted(ka - kb), ta['calls'], '->', tb['calls'])
        if kb - ka: print('GAGNÉE', os.path.basename(a)[:-7], f"T{ta['round']}", who, sorted(kb - ka), ta['calls'], '->', tb['calls'])
        la, lb = leekshots(ta), leekshots(tb)
        if ta['bulb'] and len(la) != len(lb): print('LANCERS SUR POIREAU', os.path.basename(a)[:-7], f"T{ta['round']}", f"#{ta['entity']}", ta['calls'], '->', tb['calls'], [l for l in tb['lines'] if l.startswith('[Team] objective')])
for k in sorted(S): print(k, S[k])
