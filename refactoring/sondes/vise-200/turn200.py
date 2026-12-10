"""Fiche 200 (hors dépôt) : lignes de recherche d'un tour d'un poireau dans deux bancs (motif `--grep`, défaut : ops, profil, choisi, coupures).
python3 -I turn200.py <réf.jsonl>:<côté> <nouveau.jsonl>:<côté> <combat> <poireau> <tour> [--grep regex]"""
import json, re, sys
args = sys.argv[1:]
pattern = re.compile(args[args.index('--grep') + 1] if '--grep' in args else r'\[Book\] (ops|profile|chosen|planning ops)|SEARCH CUT|COUPURE')
(pa, sa), (pb, sb) = (a.rsplit(':', 1) for a in args[:2])
fight, leek, round_ = args[2], args[3], int(args[4])
for path, side in ((pa, sa), (pb, sb)):
    for line in open(path):
        u = json.loads(line)
        if str(u['fight']) != fight or u['name'] != leek: continue
        for t in u['sides'][side]['turns']:
            if t['round'] != round_ or t['bulb']: continue
            print(f'--- {side} ops {t["ops"]} cuts {t["cuts"]}')
            for l in t['search']:
                if pattern.search(l): print('  ', l[:700])
