"""Fiche 192 : capacité de don de chaque entité, lue sur son équipement comme l'IA peut la lire (puces de fight.json, table des items) :
hcap = Σ puces de soin (types 2, 57, 12) : valeur moyenne × (1 + sagesse/100) × max(1, tours) / (recharge + 1) ;
scap = Σ puces de bouclier absolu (6, 37) : valeur moyenne × (1 + résistance/100) × max(1, tours) / (recharge + 1).
Ajoute hcap, scap aux paires. python3 -I cap192.py <items.json> <fights.txt> <pairs3.jsonl> <sortie.jsonl>"""
import json, sys, os
ITEMS, LIST, PAIRS, OUT = sys.argv[1:5]
it = json.load(open(ITEMS))
chips = it['chips']['chips']
tmpl = it['summons']['summon_templates']
caps = {}
for line in open(LIST):
    fid, d = line.split()
    raw = json.load(open(os.path.join(d, fid, 'fight.json')))
    for l in raw['data']['leeks']:
        cl = l.get('equipment', {}).get('chips') if l.get('equipment') else None
        if cl is None and l.get('summon'):
            t = next((t for t in tmpl.values() if t['name'] == l['name']), None)
            cl = t['chips'] if t else None
        h = s = 0.0
        for c in (cl or []):
            ch = chips.get(str(c))
            if ch is None:
                continue
            per = 1.0 / (ch['cooldown'] + 1) if ch['cooldown'] >= 0 else 1.0 / 64
            for e in ch['effects']:
                m = e['value1'] + e['value2'] / 2
                t = max(1, e['turns'])
                if e['type'] in (2, 57, 12):
                    h += m * (1 + (l.get('wisdom', 0) if e['type'] != 57 else 0) / 100) * t * per
                elif e['type'] in (6, 37):
                    s += m * (1 + (l.get('resistance', 0) if e['type'] == 6 else 0) / 100) * t * per
        caps[(fid, l['id'])] = (round(h, 1), round(s, 1), cl is None)
out = open(OUT, 'w')
miss = 0
for line in open(PAIRS):
    p = json.loads(line)
    c = caps.get((p['fight'], p['e']))
    if c is None or c[2]:
        miss += 1
    p['hcap'], p['scap'] = (c[0], c[1]) if c else (0.0, 0.0)
    out.write(json.dumps(p) + '\n')
print('paires sans équipement lu', miss)
