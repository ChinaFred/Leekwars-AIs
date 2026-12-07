"""Mises à mort prévues par tour (bulbes et poireaux) : A=fb8cd00, B=3561f0d, C=327. Usage : python3 kills.py <f327>"""
import json, glob, os, re, sys, collections
R = sys.argv[1]
CH = re.compile(r"^\[Book\] chosen: \[\S+ .*? dmg ([0-9.]+)")

def kills(t):
    pos = dict(t['positions']); out = set()
    dmg = 0.0
    for l in reversed(t['lines']):
        m = CH.match(l)
        if m: dmg = float(m.group(1)); break
    for call in t['calls']:
        if call.startswith('move>'):
            here = next((c for c, e in pos.items() if e['id'] == t['entity']), None)
            if here is not None: pos[call[5:]] = pos.pop(here)
            continue
        if '@' not in call: continue
        e = pos.get(call.split('@', 1)[1])
        if e and e['team'] != t['team'] and e['life'] <= dmg:
            out.add((e['id'], e['summon']))
    return out

def load(path):
    if not os.path.exists(path): return None
    d = json.load(open(path)); return {(t['start'], t['entity']): t for t in d.get('turns', [])}

S = collections.Counter(); lost = []
for v in ('33', '36'):
    for a in sorted(glob.glob(f'{R}/ab{v}/*-A.json')):
        u = os.path.basename(a)[:-7]
        A = load(a); B = load(f'{R}/ab{v}/{u}-B.json'); C = load(f'{R}/c1_{v}/{u}-B.json')
        if not (A and B and C): S['incomplets'] += 1; continue
        for k, tb in B.items():
            ta, tc = A.get(k), C.get(k)
            if not (ta and tc) or ta['error'] or tb['error'] or tc['error']: continue
            who = 'bulbe' if tb['bulb'] else 'poireau'
            ka, kb, kc = kills(ta), kills(tb), kills(tc)
            for tag, ks in (('A', ka), ('B', kb), ('C', kc)):
                S[f'{who} {tag} tués'] += len(ks)
                S[f'{who} {tag} poireaux tués'] += sum(1 for _, s in ks if not s)
            if kb - kc: lost.append((u, k, 'B→C perdu', sorted(kb - kc), sorted(kc - kb)))
            if ka - kc: S[f'{who} perdus A→C'] += len(ka - kc)
            if kc - ka: S[f'{who} gagnés A→C'] += len(kc - ka)
            if kb - kc: S[f'{who} perdus B→C'] += len(kb - kc)
            if kc - kb: S[f'{who} gagnés B→C'] += len(kc - kb)
for k in sorted(S): print(k, S[k])
for x in lost: print(*x)
