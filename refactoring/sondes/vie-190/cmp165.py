#!/usr/bin/env python3
"""Compare deux sorties de probe165.mjs graine par graine : monde changé, meilleur (clé, score, étapes), clés du faisceau,
candidats du tour 1, profondeur, travail, comptes. Usage : cmp165.py <base> <nouveau>"""
import re
import sys


def parse(path):
    seeds = {}
    cur = None
    for line in open(path, encoding="utf-8"):
        line = line.rstrip("\n")
        m = re.match(r"### seed (\d+) work (\d+) counts (.*)", line)
        if m:
            cur = {"work": int(m.group(2)), "counts": m.group(3), "lines": []}
            seeds[int(m.group(1))] = cur
        elif line.startswith("TOTALS"):
            cur = None
        elif cur is not None:
            cur["lines"].append(line)
    return seeds


def split(lines):
    head = lines[0]
    best = lines[1]
    cand = [l for l in lines if l.startswith("candidates ")][0]
    groups = [l for l in lines if l.startswith("groups ")][0]
    beam = [l for l in lines[2:] if not l.startswith("candidates ") and not l.startswith("groups ")]
    return head, best, beam, cand, groups


def key_score(node):
    m = re.match(r"best (.*)=([^:]*):(.*)", node) or re.match(r"(.*)=([^:]*):(.*)", node)
    return (m.group(1), m.group(2), m.group(3)) if m else (node, None, None)


a, b = parse(sys.argv[1]), parse(sys.argv[2])
changed = []
for seed in sorted(a):
    x, y = a[seed], b[seed]
    if x["lines"] == y["lines"] and x["work"] == y["work"]:
        continue
    changed.append(seed)
    hx, bx, beamx, cx, gx = split(x["lines"])
    hy, by, beamy, cy, gy = split(y["lines"])
    notes = []
    if hx != hy:
        notes.append(f"head {hx} -> {hy}")
    kx, sx, tx = key_score(bx)
    ky, sy, ty = key_score(by)
    if kx != ky:
        notes.append(f"best key {kx} -> {ky} score {sx} -> {sy}")
    elif sx != sy:
        notes.append(f"best score {sx} -> {sy}")
    elif tx != ty:
        notes.append("best steps hash")
    keysx = [key_score(n)[0] for n in beamx]
    keysy = [key_score(n)[0] for n in beamy]
    if keysx != keysy:
        notes.append("beam keys")
    elif [key_score(n)[1] for n in beamx] != [key_score(n)[1] for n in beamy]:
        notes.append("beam scores")
    elif beamx != beamy:
        notes.append("beam steps")
    if cx != cy:
        notes.append(f"candidates {cx.split()[1]} -> {cy.split()[1]}" if cx.split()[1] != cy.split()[1] else "candidates hash")
    if gx != gy:
        notes.append("groups")
    if x["counts"] != y["counts"]:
        notes.append(f"counts {x['counts']} -> {y['counts']}")
    if x["work"] != y["work"]:
        notes.append(f"work {x['work']} -> {y['work']} ({y['work'] - x['work']:+d})")
    print(seed, "; ".join(notes))
print("changed", len(changed), changed)
