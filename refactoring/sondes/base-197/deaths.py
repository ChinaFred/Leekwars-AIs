"""Fiche 197 : morts d'un combat (action 5) avec la manche et l'entité qui joue. python3 -I deaths.py <fight.json>..."""
import json, sys
for path in sys.argv[1:]:
    raw = json.load(open(path))
    d = raw['data']
    names = {l['id']: (l['name'], l.get('level'), l.get('team'), l.get('life')) for l in d['leeks']}
    turn, cur = 0, None
    print('==', path.split('/')[-2])
    for a in d['actions']:
        if a[0] == 6:
            turn = a[1]
        elif a[0] == 7:
            cur = a[1]
        elif a[0] == 5:
            print('  manche', turn, 'pendant le tour de', names.get(cur, (cur,))[0], ': mort de', a[1], names.get(a[1]))
