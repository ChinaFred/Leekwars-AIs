"""Fiche 199 (hors dépôt) : totaux d'un banc fusionné (cmp199.py --merged) : tours de poireau, ops moyennes, lignes de coupure, tours changés."""
import json, sys, collections
for path in sys.argv[1:]:
    tot = collections.Counter()
    for line in open(path):
        u = json.loads(line)
        base = {(t['entity'], t['round']): t for t in u['sides']['R']['turns']}
        for side in ('R', 'F'):
            for t in u['sides'][side]['turns']:
                if t['bulb']:
                    tot[side + 'bcuts'] += t['cuts']; continue
                if t['ops'] is None: continue
                tot[side + 'n'] += 1; tot[side + 'ops'] += t['ops']; tot[side + 'cuts'] += t['cuts']
                r = base.get((t['entity'], t['round']))
                if side == 'F' and r is not None and r['calls'] != t['calls']: tot['changed'] += 1
    print(path, tot['Rn'], 'ops R %.4f M F %.4f M (%.2f %%)' % (tot['Rops'] / tot['Rn'] / 1e6, tot['Fops'] / tot['Fn'] / 1e6, 100 * (tot['Fops'] / tot['Rops'] - 1)),
          'coupures R', tot['Rcuts'], 'F', tot['Fcuts'], 'bulbes', tot['Rbcuts'], tot['Fbcuts'], 'changés', tot['changed'])
