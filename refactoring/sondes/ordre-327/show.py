"""show.py <out.json> <round> <entity> : lignes et appels d'un tour rejoué."""
import json, sys
d = json.load(open(sys.argv[1]))
for t in d['turns']:
    if t['round'] == int(sys.argv[2]) and t['entity'] == int(sys.argv[3]):
        for line in t['lines']:
            print(line)
        print(t['calls'])
        print({c: (e['id'], e['name'], e['life']) for c, e in t['positions'].items()})
