"""Fixture d'un combat dans le worktree : fight.json réduit à id, date, data ; meta.json et logs.json entiers ; table des items réduite au combat
(puces et armes des poireaux, modèles de leurs puces d'invocation et puces de ces modèles), comme `contact-183/make_items.py`.
python3 make_fixture.py <dossier des combats> <worktree> <table des items complète> <id>"""
import json, os, shutil, sys
src, W, table, fid = sys.argv[1:5]
out = os.path.join(W, 'tests/fixtures/fights', fid)
os.makedirs(out, exist_ok=True)
fight = json.load(open(os.path.join(src, fid, 'fight.json')))
json.dump({'id': fight['id'], 'date': fight['date'], 'data': fight['data']}, open(os.path.join(out, 'fight.json'), 'w'), separators=(',', ':'))
for name in ('meta.json', 'logs.json'):
    shutil.copyfile(os.path.join(src, fid, name), os.path.join(out, name))
full = json.load(open(table))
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
