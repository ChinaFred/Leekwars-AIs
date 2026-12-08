"""Compare les empreintes figées de tests/book-beam-equivalence.test.mjs (EXPECTED) aux nouvelles (DUMP_BOOK_BEAM). python3 -I beamdiff.py <test.mjs> <new.json>"""
import json, re, sys
src = open(sys.argv[1]).read()
m = re.search(r'const EXPECTED = JSON\.parse\(process\.env\.DUMP_BOOK_BEAM \? "\{\}" : String\.raw`(\{.*?\n\})`\)', src, re.S)
old = json.loads(m.group(1))
new = json.load(open(sys.argv[2]))
for name in old:
    a, b = old[name], new[name]
    if a == b:
        continue
    print(name)
    for key in ('depth', 'cut', 'work'):
        if a[key] != b[key]:
            print(f'  {key} {a[key]} -> {b[key]}')
    if a['best'] != b['best']:
        print(f"  meilleur {a['best']['key']} {a['best']['score']} -> {b['best']['key']} {b['best']['score']}")
    for i, (x, y) in enumerate(zip(a['beam'], b['beam'])):
        if x != y:
            print(f"  rang {i + 1} {x['key']} {x['score']} -> {y['key']} {y['score']}")
    if a['candidates'] != b['candidates']:
        print(f"  candidats {a['candidates']} -> {b['candidates']}")
    if a['groups'] != b['groups']:
        print('  groupes changés')
