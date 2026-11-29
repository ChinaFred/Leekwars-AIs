#!/usr/bin/env python3
"""Tours de bulbe pilotés par le livre (55084891, 55084979) : issue de chaque tour, coûts journalisés."""
import json, re, sys
from bulbscan import scan, lines, RE_BOOK, RE_CUR, RE_ABS, RE_OPS
tot = dict(turns=0, asis=0, none=0, inspired=0, nothing=0, planb=0, book=0, cut=0, trunc=0)
for fid in ['55084891', '55084979']:
    f, logs, leeks, mine, bulbs, turns = scan(fid)
    c = dict(turns=0, asis=0, none=0, inspired=0, nothing=0, planb=0, book=0, cut=0, trunc=0)
    bookops = []; planb = []; dup = []
    chiefnone = {}  # (turn, bulb) -> ops du livre du chef qui a conclu none
    lastchief_lines = []
    for (turn, ent, s, e, err) in turns:
        ls = [t for (_, _, t) in lines(logs, s, e)]
        if ent in mine and ent not in bulbs:
            # livres d'alliés du chef : suite [Book] ops ... puis [Team] plan (sent to|for) #n
            pend = None
            for t in ls:
                m = RE_BOOK.search(t)
                if m: pend = int(m.group(1)) + int(m.group(2))
                m2 = re.search(r'\[Team\] plan for #(\d+): none \(nothing useful', t)
                if m2 and pend is not None: chiefnone[(turn, int(m2.group(1)))] = pend
                if '[Team] plan sent to' in t or '[Team] plan for' in t: pend = None
            continue
        if ent not in bulbs: continue
        c['turns'] += 1
        txt = '\n'.join(ls)
        if 'executed as is' in txt: c['asis'] += 1
        if 'none received' in txt: c['none'] += 1
        if 'own plan inspired' in txt: c['inspired'] += 1
        b = sum(int(m.group(1)) + int(m.group(2)) for t in ls for m in [RE_BOOK.search(t)] if m)
        if b: c['book'] += 1; bookops.append(b)
        if 'best sequence does nothing' in txt:
            c['nothing'] += 1
            if (turn, ent) in chiefnone: dup.append((turn, ent, chiefnone[(turn, ent)], b))
        m = RE_CUR.search(txt)
        if m: c['planb'] += 1; planb.append(int(m.group(2)))
        if 'SEARCH CUT' in txt: c['cut'] += 1
        if 'truncated' in txt: c['trunc'] += 1
    print(fid, c)
    print('  livres propres des bulbes : n', len(bookops), 'somme', sum(bookops), 'min', min(bookops) if bookops else None, 'max', max(bookops) if bookops else None)
    print('  plans B des bulbes (relative) : n', len(planb), 'somme', sum(planb))
    print('  doublons chef "none (nothing useful)" puis bulbe "does nothing" :', len(dup), dup)
    for k in tot: tot[k] += c[k]
print('TOTAL', tot)
