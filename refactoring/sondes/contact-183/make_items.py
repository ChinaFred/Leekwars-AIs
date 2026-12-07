"""Table des items réduite au combat : puces et armes des poireaux, modèles de toutes leurs puces d'invocation (effet 14) et puces de ces modèles."""
import json, os, sys
src, W, fid = sys.argv[1], sys.argv[2], sys.argv[3]
fight = json.load(open(os.path.join(src, fid, 'fight.json')))
full = json.load(open(os.path.join(W, 'node_modules/.cache/kassbi/bench/items.json')))
allchips = full['chips']['chips']
templates = full['summons']['summon_templates']
chips, items = set(), set()
for leek in fight['data']['leeks']:
    if leek.get('summon'):
        continue
    eq = leek.get('equipment') or {}
    chips.update(eq.get('chips', []))
    items.update(eq.get('weapons', []))
kept = {}
while True:
    added = False
    for cid in list(chips):
        for e in allchips[str(cid)]['effects']:
            if e['id'] == 14 and str(e['value1']) not in kept:
                t = templates[str(e['value1'])]
                kept[str(e['value1'])] = t
                chips.update(t['chips'])
                added = True
    if not added:
        break
red = {
    'chips': {'chips': {k: v for k, v in allchips.items() if int(k) in chips}},
    'weapons': {'weapons': {k: v for k, v in full['weapons']['weapons'].items() if v['item'] in items}},
    'summons': {'summon_templates': kept},
}
json.dump(red, open(os.path.join(W, 'tests/data', 'items-%s.json' % fid), 'w'), separators=(',', ':'))
print(sorted(chips), sorted(items), sorted(t['name'] for t in kept.values()))
