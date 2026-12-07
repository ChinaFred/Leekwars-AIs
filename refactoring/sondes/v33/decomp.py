import json, sys
W = dict(attack=1.3, kill=1.0, defense=1.0, selfHeal=0.5, progress=2.0, survival=1.0)
TW = [1, 0.6, 0.4]
def terms(s, w=W):
    sh = s.get('share') or 1
    dmg = s['damage'] or 0; reg = s.get('regained') or 0
    att = w['attack'] * sh * (dmg - reg)
    kill = w['kill'] * sh * (s['killed'] if s.get('killed') is not None else dmg) if s.get('kills') else 0
    if s.get('lossCap') is not None: loss = w['defense'] * s['lossCap']
    else: loss = w['defense'] * (s['rate'] if s.get('rate') is not None else 0.5) * (s['exposed'] or 0)
    heal = w['selfHeal'] * (s['heal'] or 0)
    prog_raw = (s['progress'] or 0) - (s['shotProgress'] if s.get('shotProgress') is not None else (s['progress'] or 0)) if dmg > 0 else (s['progress'] or 0)
    prog = w['progress'] * prog_raw
    guard = s.get('allyGuard') or 0
    summ = (s.get('summon') or {}).get('total') or 0
    base = att + kill - loss + heal + prog + guard + summ
    rest = s['score'] - base  # death cost, flee penalty, collateral...
    return dict(att=att, kill=kill, loss=-loss, heal=heal, prog=prog, guard=guard, summ=summ, rest=rest)
def fmt(s):
    t = terms(s)
    name = f"[{s['cells']} {s['combo'] or '-'}{' leap:'+s['leap'] if s.get('leap') else ''}{' sup:'+'+'.join(s['supports']) if s.get('supports') else ''}{' boost:'+'+'.join(s['boosts']) if s.get('boosts') else ''}{' summon:'+s['summon']['chip'] if s.get('summon') else ''}]"
    el = ','.join(f"{int(e[1])}" for e in (s.get('enemyLife') or []))
    extra = f" lethal P={s['death']:.2f} lim={s['limit']:.0f}" if s.get('lethal') else ''
    keep = f" keep={[(round(k['p'],2), round(k['score'],1)) for k in s['keep']]}" if s.get('keep') else ''
    return (f"k{s['k']} life {s['startLife']:.0f} foe {el} {name} dmg {s['damage']:.0f} reg {s.get('regained') or 0:.0f} exp {s['exposed']:.0f} rate {s.get('rate') if s.get('rate') is None else round(s['rate'],2)} "
            f"cap {s.get('lossCap')} danger {s['danger']:.0f} share {s.get('share') or 1} | s {s['score']:.1f} = att {t['att']:.1f} kill {t['kill']:.1f} loss {t['loss']:.1f} heal {t['heal']:.1f} "
            f"prog {t['prog']:.1f} guard {t['guard']:.1f} summ {t['summ']:.1f} other(death/flee) {t['rest']:.1f}{extra}{keep}")
def load(path, turn):
    out = {}
    for line in open(path):
        d = json.loads(line)
        if d['turn'] != turn: continue
        out.setdefault((d['level'], d['kind']), []).append(d['data'])
    return out
def chain(n):
    lines = [f"  TOTAL {n['score']:.1f} (beyond {n.get('beyond')}, nextSummon {n.get('nextSummon')}, summoned {n.get('summoned')})"]
    acc = 0
    for i, s in enumerate(n['steps']):
        lines.append(f"    w{TW[min(i,2)]} " + fmt(s))
        acc += TW[min(i, 2)] * s['score']
    lines.append(f"    Σ w×s = {acc:.1f} ; reste (keep, bulbes, invocation future) = {n['score'] - acc:.1f}")
    return "\n".join(lines)
if __name__ == '__main__':
    path, turn = sys.argv[1], int(sys.argv[2])
    D = load(path, turn)
    final = D.get((99, 'final'), [[]])[-1]
    print(f"=== tour {turn} : faisceau final ({len(final)} enchaînements)")
    for n in final[:3]: print(chain(n))
    # deepest level nodes
    levels = sorted(k for k in D if k[1] == 'next')
    deepest = D[levels[-1]][-1] if levels else []
    shoot = [n for n in deepest if n['steps'] and (n['steps'][0]['damage'] or 0) > 0]
    shoot.sort(key=lambda n: -n['score'])
    print(f"=== meilleurs enchaînements qui tirent au tour joué (niveau {levels[-1][0]+1 if levels else '?'}, {len(shoot)} sur {len(deepest)})")
    for n in shoot[:int(sys.argv[3]) if len(sys.argv) > 3 else 2]: print(chain(n))
    sink = D.get((0, 'sink'), [[]])[-1]
    sh = sorted([s for s in sink if (s['damage'] or 0) > 0], key=lambda s: -s['score'])
    print(f"=== tour joué : {len(sink)} candidats, {len(sh)} qui tirent ; 3 meilleurs qui tirent (score d'étape)")
    for s in sh[:3]: print("    " + fmt(s))
    ns = sorted([s for s in sink if not (s['damage'] or 0) > 0], key=lambda s: -s['score'])
    print("=== 3 meilleurs sans tir")
    for s in ns[:3]: print("    " + fmt(s))
