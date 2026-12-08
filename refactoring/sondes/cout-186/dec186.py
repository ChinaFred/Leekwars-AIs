"""Décompose les enchaînements vidés (instr184) : python3 dec184.py <dump.jsonl> [--level L] [--n N] [--order F] [préfixes de 1re étape...]
Poids des bulbes (BULB_WEIGHTS). Terme 'ord' : (F-1) x attack x ordered (F : facteur d'ordre)."""
import json, sys
W = dict(attack=0.4, kill=0.2, defense=0, shield=0, selfHeal=0, allyHeal=2, allyBoost=1.5, progress=1.25, survival=1)
TW = [1, 0.6, 0.4]
args = sys.argv[1:]
def opt(name, cast, default):
    if name in args:
        i = args.index(name); v = cast(args[i + 1]); del args[i:i + 2]; return v
    return default
level = opt('--level', int, None); n = opt('--n', int, 5); F = opt('--order', float, 1.5)
for kv in opt('--weights', str, '').split(','):
    if '=' in kv: W[kv.split('=')[0]] = float(kv.split('=')[1])
dump, prefixes = args[0], args[1:]
levels = {}
for line in open(dump):
    d = json.loads(line); levels[d['level']] = d['data']
L = level if level is not None else max(k for k in levels if k != 99)
def terms(s):
    sh = s.get('share') or 1; dmg = s['damage'] or 0; reg = s.get('regained') or 0
    t = {}
    t['att'] = W['attack'] * sh * (dmg - reg)
    t['kill'] = W['kill'] * sh * (s['killed'] if s.get('killed') is not None else dmg) if s.get('kills') else 0
    t['team'] = sh * (s.get('spared') or 0)
    t['ord'] = (F - 1) * W['attack'] * (s.get('ordered') or 0)
    t['aid'] = W['allyHeal'] * (s.get('allyHeal') or 0) + W['allyBoost'] * (s.get('allyBoost') or 0) + (s.get('allyGuard') or 0)
    prog = ((s['progress'] or 0) - (s['shotProgress'] if s.get('shotProgress') is not None else (s['progress'] or 0))) if dmg > 0 else (s['progress'] or 0)
    t['prog'] = W['progress'] * prog
    t['inv'] = (s.get('summon') or {}).get('total') or 0
    t['mort'] = -(s.get('deathCost') or 0)
    t['coll'] = -(s.get('collateral') or 0)
    t['fuite'] = -(s.get('flee') or 0)
    t['amis'] = -(s.get('allyLoss') or 0)
    t['autre'] = s['score'] - sum(t.values())
    keep = 0
    for w in (s.get('keep') or []): keep += w['p'] * (w['score'] - s['score'])
    t['keep'] = keep
    return t
def name(s, parts=True):
    return f"{s['cells']} {s['combo'] or '-'}{'>#'+str(s['target']) if s.get('target') is not None and s['combo'] else ''}{' +' + '+'.join(map(str, s['supports'])) if s.get('supports') else ''}"
def chain(nd):
    out = [f"  TOTAL {nd['score']:.2f} (invocation future {nd.get('nextSummon') or 0:.2f}, au-delà {nd.get('beyond') or 0:.2f}) PV fin {nd.get('endLife')} vivant {nd.get('endAlive')}"]
    acc = 0
    allies = nd.get('allies') or []
    for i, s in enumerate(nd['steps']):
        t = terms(s); w = TW[min(i, 2)]; alive = s.get('alive') if s.get('alive') is not None else 1
        a = allies[i] if i < len(allies) else 0
        part = w * alive * (s['score'] + t['keep'] + a); acc += part
        foe = ','.join(f"#{e[0]}:{e[1]:.0f}" for e in (s.get('enemyLife') or []))
        wn = s.get('win')
        if wn:
            foe += f" P {wn['chance']:.3f}{' dernier' if wn['last'] else ''} tué {wn['score']:.1f} raté-dmg {wn['missed']:.1f}"
        out.append(f"    T{i+1} x{w} vivant {alive:.3f} [{name(s)}] parts {s.get("parts")} PV {s['startLife']:.1f} dmg {s['damage']:.1f} expo {s['exposed']:.1f} danger {s['danger']:.1f} lim {s['limit']:.1f} "
                   f"{'LÉTAL %.2f' % s['death'] if s.get('lethal') else ''}{' TUE' if s.get('kills') else ''} ennemis {foe}")
        out.append("        étape %.2f = " % s['score'] + ' '.join(f"{k} {v:+.2f}" for k, v in t.items() if k != 'keep' and abs(v) > 1e-9) +
                   f" ; keep {t['keep']:+.2f} ; bulbes {a:+.2f} -> pondérée {part:.2f}")
    out.append(f"    somme pondérée {acc:.2f} ; reste {nd['score'] - acc:.2f}")
    return "\n".join(out)
nodes = sorted(levels[L], key=lambda x: -x['score'])
print(f"niveau {L} : {len(nodes)} enchaînements")
sel = nodes if not prefixes else [nd for nd in nodes if any(name(nd['steps'][0]).startswith(p) for p in prefixes)]
for nd in sel[:n]: print(chain(nd))
