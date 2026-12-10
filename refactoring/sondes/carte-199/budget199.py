"""Fiche 199 (hors dépôt) : tours changés (appels différents) d'un banc fusionné, et parmi eux ceux sans aucune trace de budget (ni coupure, ni
niveau sauté, ni plafond) dans l'un et l'autre côté : un tel tour serait un choix changé hors budget."""
import json, re, sys
for path in sys.argv[1:]:
    changed = free = 0
    for line in open(path):
        u = json.loads(line)
        base = {(t['entity'], t['round']): t for t in u['sides']['R']['turns']}
        for t in u['sides']['F']['turns']:
            r = base.get((t['entity'], t['round']))
            if r is None or r['calls'] == t['calls']: continue
            changed += 1
            budget = lambda x: x['cuts'] > 0 or any(re.search(r'skipped level|SEARCH CUT|COUPURE|remaining ops|cut:', s) for s in x['search'])
            if not budget(t) and not budget(r):
                free += 1
                print('  hors budget ?', u['fight'], u['name'], 'R%d' % t['round'], r['calls'], t['calls'])
    print(path, 'changés', changed, 'sans trace de budget', free)
