"""Recompte du banc 176 (tours validés) avec une lecture des dégâts qui tolère « allies … » dans la ligne chosen :
python3 recount.py <sortie.jsonl>. Liste les tours changés dont la ligne n'était pas lue par analyse.py et refait les totaux."""
import json, re, sys
STEP = re.compile(r'\[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) (?:allies [-\d.]+ \([-\d.]+\) )?danger ([\d.e+-]+) s (-?[\d.]+)')
OLD = re.compile(r'\[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) danger ([\d.e+-]+) s (-?[\d.]+)([^\]]*)\]')
def dmg(line, rx):
    m = rx.search(line or '')
    return None if m is None else float(m.group(4))
rows = []
for line in open(sys.argv[1]):
    d = json.loads(line)
    if d['kind'] != 'unit': continue
    for r in d.get('rows', []):
        if r.get('valid') is False: continue
        rows.append((d['fight'], r['round'], d['leek'], r))
tot = {'old_a': 0, 'old_b': 0, 'new_a': 0, 'new_b': 0}; more = less = 0; fixed = []
for f, rnd, leek, r in rows:
    a, b = (r['a'] or {}).get('chosen'), (r['b'] or {}).get('chosen')
    oa, ob, na, nb = dmg(a, OLD) or 0, dmg(b, OLD) or 0, dmg(a, STEP) or 0, dmg(b, STEP) or 0
    tot['old_a'] += oa; tot['old_b'] += ob; tot['new_a'] += na; tot['new_b'] += nb
    if (oa, ob) != (na, nb): fixed.append((f, rnd, leek, oa, ob, na, nb, r['keyChanged'] or r['actionsChanged']))
    if r['keyChanged'] or r['actionsChanged']:
        if nb > na + 0.05: more += 1
        elif nb < na - 0.05: less += 1
print('lignes relues autrement :', len(fixed))
for x in fixed: print('  %s:%s %s ancien %.1f -> %.1f ; relu %.1f -> %.1f ; changé %s' % x)
print('dégâts tour 1 : ancien %.1f -> %.1f (%+.1f) ; relu %.1f -> %.1f (%+.1f, %+.2f %%)' % (tot['old_a'], tot['old_b'], tot['old_b'] - tot['old_a'], tot['new_a'], tot['new_b'], tot['new_b'] - tot['new_a'], 100 * (tot['new_b'] - tot['new_a']) / tot['new_a']))
print('tours changés relus : plus de dégâts', more, ', moins', less)
