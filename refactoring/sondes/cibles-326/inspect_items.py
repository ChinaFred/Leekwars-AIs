import json, sys
W = sys.argv[1]
full = json.load(open(W + '/node_modules/.cache/kassbi/bench/items.json'))
print(len(full['chips']['chips']), len(full['weapons']['weapons']), len(full['summons']['summon_templates']))
t = full['summons']['summon_templates']
print({k: (v['name'], v['chips']) for k, v in t.items()})
w = list(full['weapons']['weapons'].items())[0]
print(w[0], {k: w[1].get(k) for k in ('id', 'item', 'template', 'name')})
c = list(full['chips']['chips'].items())[0]
print(c[0], {k: c[1].get(k) for k in ('id', 'template', 'name')})
d = json.load(open(W + '/tests/data/items-55451385.json'))
f = json.load(open(W + '/tests/fixtures/fights/55451385/fight.json'))
for l in f['data']['leeks']:
    print(l['name'], l.get('summon'), str(l.get('equipment'))[:300])
print(sorted(int(x) for x in d['chips']['chips']), sorted(int(x) for x in d['weapons']['weapons']), sorted(d['summons']['summon_templates']))
acts = f['data']['actions']
print(sorted({tuple(a[:1]) + (a[3] if len(a) > 3 else None,) for a in acts if a[0] in (12, 13)}))
