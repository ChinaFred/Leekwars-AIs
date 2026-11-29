#!/usr/bin/env python3
"""Distribution des lignes Operations: par maximum ; coupures 'global cap' : dépassement et queue de fin de tour."""
import json, os, re, statistics as st
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
RE_OPS = re.compile(r'Operations: (\d+)/(\d+)')
RE_CUT = re.compile(r'SEARCH CUT \[livre\] cause=operations reserve \(global cap\) ops=(\d+)/(\d+)')
RE_ANYCUT = re.compile(r'SEARCH CUT \[([^\]]+)\] cause=([^=]+?) ops=(\d+)/(\d+)')
bymax = {}; cuts = []; n_fights = 0
for fid in sorted(os.listdir(ROOT)):
    try: logs = json.load(open(f'{ROOT}/{fid}/logs.json'))
    except Exception: continue
    if not logs: continue
    logs = logs[next(iter(logs))]
    if not isinstance(logs, dict): continue
    n_fights += 1
    seq = []
    for k in sorted(logs, key=int):
        for e in logs[k]:
            if len(e) > 2 and isinstance(e[2], str): seq.append(e[2])
    version = next((t[10:17] for t in seq if t.startswith('Version')), '')
    pending = []  # coupures global cap du tour en cours
    for t in seq:
        if 'TURN START' in t: pending = []
        m = RE_CUT.search(t)
        if m: pending.append((int(m.group(1)), int(m.group(2))))
        m = RE_OPS.search(t)
        if m:
            x, mx = int(m.group(1)), int(m.group(2))
            bymax.setdefault(mx, []).append((x / mx, fid, version))
            for (c, cm) in pending: cuts.append(dict(fid=fid, cut=c, max=cm, end=x, version=version))
            pending = []
print('combats avec journal', n_fights)
for mx, v in sorted(bymax.items()):
    fr = sorted(x for x, _, _ in v)
    print(f'max {mx}: tours {len(fr)} med {st.median(fr)*100:.1f}% p90 {fr[int(len(fr)*0.9)]*100:.1f}% max {fr[-1]*100:.1f}%  >=75%: {sum(1 for x in fr if x>=0.75)}  >=60%: {sum(1 for x in fr if x>=0.60)} >=95%: {sum(1 for x in fr if x>=0.95)}')
print('coupures global cap', len(cuts))
import collections
for c in cuts:
    # plafond le plus proche en dessous : 0.80 ou 0.95 (ou moins la reserve)
    for cap in (0.95, 0.80, 0.75):
        if c['cut'] >= cap * c['max']: c['cap'] = cap; break
    else: c['cap'] = None
    c['over'] = None if c['cap'] is None else c['cut'] - c['cap'] * c['max']
    c['tail'] = c['end'] - c['cut']
ov = sorted(c['over'] for c in cuts if c['over'] is not None); tl = sorted(c['tail'] for c in cuts)
print('par maximum :', collections.Counter(c['max'] for c in cuts), 'par plafond :', collections.Counter(c['cap'] for c in cuts))
if ov: print('depassement a la detection : med', st.median(ov), 'p90', ov[int(len(ov)*0.9)], 'max', ov[-1])
if tl: print('queue (Operations fin - ops de la coupure) : med', st.median(tl), 'p90', tl[int(len(tl)*0.9)], 'max', tl[-1])
worst = sorted(cuts, key=lambda c: -(c['over'] or 0) - c['tail'])[:5]
for c in worst: print('  ', c)
