"""Aperçu d'un vidage de faisceau de la 177 (beamdump.py) : python3 -I peekdump.py <vidage.jsonl> <tour>"""
import json, sys
for line in open(sys.argv[1]):
    r = json.loads(line)
    if r['turn'] != int(sys.argv[2]):
        continue
    print('clés', list(r.keys()))
    n = r['nodes'][0]
    print('clés du nœud', list(n.keys()))
    for s in n['steps']:
        print(json.dumps(s)[:1500])
    print('niveaux', {k: len(v) for k, v in r.get('levels', {}).items()})
    print({k: v for k, v in r.items() if k not in ('nodes', 'levels')})
