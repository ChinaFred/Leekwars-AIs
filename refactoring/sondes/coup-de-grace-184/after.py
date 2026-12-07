"""Ce que fait une invocation ennemie épargnée après un tour donné (combat réel) : dégâts qu'elle inflige par manche, cibles, sa mort.
python3 after.py <fight.json> <id ennemi> <manche>"""
import json, sys
f, eid, rnd = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
d = json.load(open(f))['data']
names = {l['id']: (l['name'], l.get('team')) for l in d['leeks']}
acts = d['actions']
r = 0
who = None
out = {}
for a in acts:
    if a[0] == 6:
        r = a[1]
    elif a[0] == 7:
        who = a[1]
    elif a[0] in (101, 108, 109, 110, 111) and who == eid and r >= rnd:
        out.setdefault(r, []).append((a[1], names.get(a[1], ('?',))[0], a[2]))
    elif a[0] == 5 and a[1] == eid:
        print('mort de', eid, names[eid], 'manche', r, 'tour de', who, names.get(who, ('?',))[0])
        break
tot = 0
for k in sorted(out):
    s = sum(x[2] for x in out[k])
    tot += s
    print('manche', k, 'dégâts', s, out[k])
print('total', tot)
