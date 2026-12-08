"""Aperçu d'un enregistrement de meas185.jsonl (fiche 191) : python3 -I peek.py <meas.jsonl>"""
import json, sys
for i, l in enumerate(open(sys.argv[1])):
    u = json.loads(l)
    if u['team'] and 'rows' in u['result']:
        r = u['result']
        print({k: v for k, v in u.items() if k != 'result'})
        print('entities', r['entities'])
        rows = [x for x in r['rows'] if x['dump']]
        print(len(r['rows']), len(rows))
        print(json.dumps(rows[3])[:1500])
        print(r['events'][:40])
        break
