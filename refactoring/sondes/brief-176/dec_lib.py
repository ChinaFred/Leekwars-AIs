"""Termes du score d'une étape sondée et décomposition d'un enchaînement (extrait de dec.py)."""
import json, re, sys
W = {}
TW = [1, 0.6, 0.4]
def terms(s):
    sh = s.get('share') or 1
    dmg = s['damage'] or 0; reg = s.get('regained') or 0
    att = W['attack'] * sh * (dmg - reg)
    kill = W['kill'] * sh * (s['killed'] if s.get('killed') is not None else dmg) if s.get('kills') else 0
    if s.get('lossCap') is not None: loss = W['defense'] * s['lossCap']
    else: loss = W['defense'] * (s['rate'] if s.get('rate') is not None else 0.5) * (s['exposed'] or 0)
    heal = W['selfHeal'] * (s['heal'] or 0)
    shield = W.get('shield', 0) * (s.get('shield') or 0)
    prog_raw = ((s['progress'] or 0) - (s['shotProgress'] if s.get('shotProgress') is not None else (s['progress'] or 0))) if dmg > 0 else (s['progress'] or 0)
    prog = W['progress'] * prog_raw
    summ = (s.get('summon') or {}).get('total') or 0
    dc = s.get('deathCost') or 0
    keep = 0
    for w in (s.get('keep') or []): keep += w['p'] * (w['score'] - s['score'])
    other = s['score'] - (att + kill - loss + heal + shield + prog + summ - dc)
    return dict(att=att, kill=kill, loss=-loss, heal=heal, shield=shield, prog=prog, summ=summ, death=-dc, other=other, keep=keep)
def name(s):
    return (f"{s['cells']} {s['combo'] or '-'}{' leap' if s.get('leap') else ''}{' +' + '+'.join(s['supports']) if s.get('supports') else ''}"
            f"{' b:' + '+'.join(s['boosts']) if s.get('boosts') else ''}{' S:' + s['summon']['chip'] if s.get('summon') else ''}")
def chain(nd):
    out = [f"  TOTAL {nd['score']:.1f}  (invocation future {nd.get('nextSummon') or 0:.1f}, au-delà {nd.get('beyond') or 0:.1f})"]
    acc = 0
    for i, s in enumerate(nd['steps']):
        t = terms(s); w = TW[min(i, 2)]; alive = s.get('alive')
        kept = s['score'] + t['keep']
        acc += w * (alive if alive is not None else 1) * kept
        lethal = f" LÉTAL P={s['death']:.2f}" if s.get('lethal') else ''
        foe = ','.join(f"{int(e[1])}" for e in (s.get('enemyLife') or []))
        out.append(f"    T{i + 1} ×{w}{'' if alive is None else ' alive %.2f' % alive} [{name(s)}] PV {s['startLife']:.0f} ennemi {foe} dmg {s['damage']:.0f} soin {s['heal']:.0f} rendu {s.get('restored') or 0:.0f} expo {s['exposed']:.0f} "
                   f"frac {s.get('rate') if s.get('rate') is None else round(s['rate'], 3)} lim {s['limit']:.0f}{lethal}{' TUE' if s.get('kills') else ''}{' GAGNE' if s.get('won') else ''}")
        out.append(f"        étape {s['score']:.1f} = att {t['att']:.1f} kill {t['kill']:.1f} perte {t['loss']:.1f} soin {t['heal']:.1f} boucl {t['shield']:.1f} prog {t['prog']:.1f} "
                   f"invoc {t['summ']:.1f} mort {t['death']:.1f} autre {t['other']:.1f} ; keep {t['keep']:+.1f} -> gardée {kept:.1f} ; pondérée {w * kept:.1f}")
    out.append(f"    Σ poids × gardée = {acc:.1f} ; reste (invocation future, au-delà, alliés, bulbes) = {nd['score'] - acc:.1f}")
    return "\n".join(out)
