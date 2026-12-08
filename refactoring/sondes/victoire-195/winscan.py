"""Fiche 195 : dans les journaux de combats réels (v40 et plus), tours où une étape du tour joué tente la victoire (` win P`, dernier ennemi)
sans être choisie : P, score de la tentative, étape choisie. python3 -I winscan.py <dossier des combats>"""
import json, os, re, sys
root = sys.argv[1]
BEAM = re.compile(r'^\[Book\] beam (-?[\d.]+): \[([^\]]*)\]')


def strings(x):
    if isinstance(x, str):
        yield x
    elif isinstance(x, list):
        for y in x:
            yield from strings(y)
    elif isinstance(x, dict):
        for y in x.values():
            yield from strings(y)


for fid in sorted(os.listdir(root)):
    p = os.path.join(root, fid, 'logs.json')
    if not os.path.exists(p):
        continue
    d = json.load(open(p))
    for farmer, turns in d.items():
        for action, entries in turns.items():
            lines = [s for s in strings(entries) if s.startswith('[')]
            chosen = next((l for l in lines if l.startswith('[Book] chosen')), None)
            if chosen is None:
                continue
            firsts = []
            for l in lines:
                m = BEAM.match(l)
                if m:
                    firsts.append((float(m.group(1)), m.group(2)))
            tries = [(s, st) for s, st in firsts if re.search(r' win (0\.\d+|1\.00)', st)]
            if not tries:
                continue
            best = max(tries, key=lambda x: x[0])
            if best[1] in chosen:
                print(f"{fid} action {action}: JOUÉE {best[1][:120]}")
                continue
            print(f"{fid} action {action}: tentative {best[1][:120]} (chaîne {best[0]}) | {chosen[15:150]}")
