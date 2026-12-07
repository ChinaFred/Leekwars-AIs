"""Enchaînements sondés (BEAM_DUMP, kind next) dont le tour 1 commence par `prefix` : python3 chain.py dump.jsonl me prefix [n]"""
import json, sys
path, me, prefix = sys.argv[1], int(sys.argv[2]), sys.argv[3]
n = int(sys.argv[4]) if len(sys.argv) > 4 else 3
r = lambda x: None if x is None else round(x, 1)
for line in open(path):
    d = json.loads(line)
    if d['me'] != me: continue
    nodes = sorted(d['data'], key=lambda x: -x['score'])
    print('level', d['level'], 'nodes', len(nodes), 'top', r(nodes[0]['score']))
    shown = 0
    for node in nodes:
        s0 = node['steps'][0]
        if not (s0['cells'] + ' ' + s0['combo'] + ' ' + str(s0.get('supports'))).startswith(prefix): continue
        print('  score', r(node['score']), 'beyond', node.get('beyond'))
        for s in node['steps']:
            print('    ', s['cells'], s['combo'], s.get('supports'), 'dmg', r(s.get('damage')), 'heal', r(s.get('heal')), 'life', r(s.get('startLife')),
                  'danger', r(s.get('danger')), 'exp', r(s.get('exposed')), 'rate', s.get('rate'), 'lethal', s.get('lethal'), 'death', s.get('death'),
                  'limit', r(s.get('limit')), 'score', r(s.get('score')), 'won', s.get('won'), 'kills', s.get('kills'), 'keep', s.get('keep'), 'restored', r(s.get('restored')))
        shown += 1
        if shown >= n: break
