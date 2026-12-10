"""Fiche 203 (copie de f196/make_fixture.py, table des items en 4e argument). Fixture d'un combat : fight.json réduit à id, date, data ; meta.json et logs.json entiers ; table des items réduite au combat."""
import json, os, shutil, sys
src, W, fid = sys.argv[1], sys.argv[2], sys.argv[3]
out = os.path.join(W, 'tests/fixtures/fights', fid)
os.makedirs(out, exist_ok=True)
fight = json.load(open(os.path.join(src, fid, 'fight.json')))
json.dump({'id': fight['id'], 'date': fight['date'], 'data': fight['data']}, open(os.path.join(out, 'fight.json'), 'w'), separators=(',', ':'))
for name in ('meta.json', 'logs.json'):
    shutil.copyfile(os.path.join(src, fid, name), os.path.join(out, name))
full = json.load(open(sys.argv[4]))
templates = full['summons']['summon_templates']
chips, items, names = set(), set(), set()
for leek in fight['data']['leeks']:
    if leek.get('summon'):
        names.add(leek['name'])
        continue
    eq = leek.get('equipment') or {}
    chips.update(eq.get('chips', []))
    items.update(eq.get('weapons', []))
kept = {k: v for k, v in templates.items() if v['name'] in names}
for v in kept.values():
    chips.update(v['chips'])
red = {
    'chips': {'chips': {k: v for k, v in full['chips']['chips'].items() if int(k) in chips}},
    'weapons': {'weapons': {k: v for k, v in full['weapons']['weapons'].items() if v['item'] in items}},
    'summons': {'summon_templates': kept},
}
json.dump(red, open(os.path.join(W, 'tests/data', 'items-%s.json' % fid), 'w'), separators=(',', ':'))
print(sorted(chips), sorted(items), sorted(names))
