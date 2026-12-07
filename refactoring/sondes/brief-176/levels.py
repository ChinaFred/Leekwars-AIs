"""Tous les enchaînements sondés par niveau, une ligne chacun : python3 levels.py <dump.jsonl> [préfixe T1] [--max N]"""
import json, sys
args = sys.argv[1:]
mx = 40
if '--max' in args: i = args.index('--max'); mx = int(args[i + 1]); del args[i:i + 2]
path = args[0]; pre = args[1] if len(args) > 1 else ''
def nm(s): return f"{s['cells']} {s['combo'] or '-'}{' leap' if s.get('leap') else ''}{'+' + '+'.join(s['supports']) if s.get('supports') else ''}{' b:' + '+'.join(s['boosts']) if s.get('boosts') else ''}{' S:' + s['summon']['chip'] if s.get('summon') else ''}"
for line in open(path):
    d = json.loads(line)
    if d['kind'] != 'next': continue
    nodes = [n for n in sorted(d['data'], key=lambda n: -n['score']) if nm(n['steps'][0]).startswith(pre)]
    print('niveau', d['level'], 'n', len(d['data']), 'retenus', len(nodes))
    for n in nodes[:mx]:
        print('  %.1f' % n['score'], ' | '.join(f"{nm(s)} d{s['damage']:.0f} L{s['startLife']:.0f} x{s['exposed']:.0f} r{(s.get('rate') or 0):.2f} lim{s['limit']:.0f}{' LET%.2f' % s['death'] if s['lethal'] else ''}{' K' if s.get('kills') else ''}{' W' if s.get('won') else ''} dc{s.get('deathCost') or 0:.0f} s{s['score']:.1f}{' kp%+.0f' % sum(w['p'] * (w['score'] - s['score']) for w in s['keep']) if s.get('keep') else ''}" for s in n['steps']), 'ns %.1f' % (n.get('nextSummon') or 0), 'by %.1f' % (n.get('beyond') or 0))
