#!/usr/bin/env python3
"""Par tour de Kassbi planifié par le livre : danger de la case finale (ligne « [Book] chosen ») contre dégâts réellement subis jusqu'à son tour suivant.
Détaille les coups directs (101), le poison (110), et la vulnérabilité absolue (27) / relative (26) posée sur lui pendant la phase adverse."""
import json, os, re, sys, collections
ROOT = '/home/user/Leekwars-AIs/LWGarden/Data/fights'
CHOSEN = re.compile(r'\[Book\] chosen: \[[^\]]*? danger ([0-9.]+) s ')
rows = []
for fid in sorted(os.listdir(ROOT)):
    try:
        f = json.load(open(f'{ROOT}/{fid}/fight.json')); m = json.load(open(f'{ROOT}/{fid}/meta.json')); logs = json.load(open(f'{ROOT}/{fid}/logs.json'))
    except Exception: continue
    leeks = {l['id']: l for l in f['data']['leeks']}
    me = [i for i, l in leeks.items() if l.get('farmer') == m['farmer_id'] and not l.get('summon') and l['name'] == 'Kassbi']
    if not me: continue
    me = me[0]
    lg = logs.get(str(m['farmer_id'])) or {}
    acts = f['data']['actions']
    # indices des tours de Kassbi
    starts = [i for i, a in enumerate(acts) if a[0] == 7 and a[1] == me]
    version = None
    for k, es in lg.items():
        for e in es:
            if len(e) > 2 and isinstance(e[2], str) and e[2].startswith('Version'): version = e[2][10:17]
    weapons = set()
    for l in leeks.values():
        if l['team'] != leeks[me]['team'] and not l.get('summon'):
            weapons |= set((l.get('equipment') or {}).get('weapons', []))
    for n, s in enumerate(starts):
        e = starts[n + 1] if n + 1 < len(starts) else len(acts)
        # fin de mon tour = premier END_TURN(8) de moi après s
        end = next((i for i in range(s, e) if acts[i][0] == 8 and acts[i][1] == me), None)
        if end is None: continue
        danger = None
        for i in range(s, end + 1):
            for entry in lg.get(str(i), []):
                if len(entry) > 2 and entry[0] == me and isinstance(entry[2], str):
                    mm = CHOSEN.search(entry[2])
                    if mm: danger = float(mm.group(1))
        if danger is None: continue
        direct = []; poison = 0; vuln_abs = 0; vuln_rel = 0; died = False
        for i in range(end + 1, e):
            a = acts[i]
            if a[0] == 101 and a[1] == me: direct.append(a[2])
            elif a[0] == 110 and a[1] == me: poison += a[2]
            elif a[0] in (301, 302) and len(a) >= 8 and a[4] == me and a[5] == 27: vuln_abs += a[6]
            elif a[0] in (301, 302) and len(a) >= 8 and a[4] == me and a[5] == 26: vuln_rel += a[6]
            elif a[0] == 5 and a[1] == me: died = True
        rows.append(dict(fid=fid, version=version, turn=n + 1, danger=danger, direct=sum(direct), hits=len(direct), hitlist=direct, poison=poison, vabs=vuln_abs, vrel=vuln_rel, died=died,
                         shotgun=41 in weapons, neutrino=182 in weapons, life=None))
json.dump(rows, open(os.path.join(os.path.dirname(__file__), 'danger_rows.json'), 'w'))
print('tours de Kassbi avec plan du livre :', len(rows), 'dans', len({r['fid'] for r in rows}), 'combats')
def stat(label, rs):
    n = len(rs)
    if not n: print(label, ': 0'); return
    over = [r for r in rs if r['direct'] > r['danger'] + 0.5]
    d = sum(r['danger'] for r in rs); t = sum(r['direct'] for r in rs)
    print(f"{label}: {n} tours, danger total {d:.0f}, subis (coups directs) {t}, ratio {t / d if d else float('nan'):.2f}, tours où subis > danger : {len(over)} ({100 * len(over) / n:.1f} %), excès total {sum(r['direct'] - r['danger'] for r in over):.0f}")
stat('tous', rows)
stat('danger > 0', [r for r in rows if r['danger'] > 0])
stat('danger > 0, vulnérabilité absolue posée sur moi', [r for r in rows if r['danger'] > 0 and r['vabs'] > 0])
stat('danger > 0, vulnérabilité relative posée sur moi', [r for r in rows if r['danger'] > 0 and r['vrel'] > 0])
stat('danger > 0, aucune vulnérabilité', [r for r in rows if r['danger'] > 0 and r['vabs'] == 0 and r['vrel'] == 0])
stat('danger = 0', [r for r in rows if r['danger'] == 0])
print('combats où une vulnérabilité absolue a été posée sur Kassbi :', len({r['fid'] for r in rows if r['vabs'] > 0}), '; relative :', len({r['fid'] for r in rows if r['vrel'] > 0}))
print('\nTours où subis > danger ET vulnérabilité (les plus forts excès) :')
for r in sorted([r for r in rows if r['direct'] > r['danger'] + 0.5 and (r['vabs'] or r['vrel']) and r['danger'] > 0], key=lambda r: r['danger'] - r['direct'])[:15]:
    print(f"  {r['fid']} v{r['version']} T{r['turn']}: danger {r['danger']:.1f}, subis {r['direct']} en {r['hits']} coups {r['hitlist']}, vuln abs +{r['vabs']} rel +{r['vrel']}%, mort {r['died']}")
