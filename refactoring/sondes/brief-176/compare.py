"""Avant / après d'un tour sondé : python3 compare.py <id> <tour> [--full]
Lit runs/<id>-<tour>-{before,after}.{jsonl,txt}. Pour le tour 1 retenu par chaque build, le meilleur enchaînement qui commence par lui dans
chaque build (niveau le plus profond où il figure), décomposé par tour simulé (dec.py)."""
import json, re, sys, importlib.util
B = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/brief176'
fid, rnd = sys.argv[1], sys.argv[2]
full = '--full' in sys.argv
spec = importlib.util.spec_from_file_location('dec0', B + '/dec_lib.py'); lib = importlib.util.module_from_spec(spec); spec.loader.exec_module(lib)
def load(v):
    levels = {}; final = None
    for line in open(f'{B}/runs/{fid}-{rnd}-{v}.jsonl'):
        d = json.loads(line)
        if d['kind'] == 'next': levels.setdefault(d['level'], []).append(d['data'])
        if d['kind'] == 'final': final = d['data']
    return {k: v[-1] for k, v in levels.items()}, final
txt = {v: open(f'{B}/runs/{fid}-{rnd}-{v}.txt').read() for v in ('before', 'after')}
W = {k: float(v) for k, v in re.findall(r'(\w+) ([\d.]+)', re.search(r'profile weights (.*?):', txt['before']).group(1))}
lib.W.update(W)
D = {v: load(v) for v in ('before', 'after')}
def chosen(v):
    levels, final = D[v]
    top = (final or levels[max(levels)])
    top = sorted(top, key=lambda n: -n['score'])[0] if final is None else top[0]
    return lib.name(top['steps'][0])
def best(v, t1):
    levels, final = D[v]
    for L in sorted(levels, reverse=True):
        sel = sorted([n for n in levels[L] if lib.name(n['steps'][0]) == t1], key=lambda n: -n['score'])
        if sel: return L, sel[0]
    return None, None
cb, ca = chosen('before'), chosen('after')
print(f'### {fid} T{rnd} ; poids {W}')
for v in ('before', 'after'):
    m = re.search(r'\| \[Book\] chosen: (.*)', txt[v]); print(f'  {v} chosen: {m.group(1)[:200] if m else "-"}')
    m = re.search(r'\| \[Book\] unchosen.*', txt[v]); print(f'  {v} {m.group(0)[4:400] if m else ""}')
    m = re.search(r'\| \[Book\] danger by enemy.*', txt[v]); print(f'  {v} {m.group(0)[4:200] if m else ""}')
    m = re.search(r'profile weights.*?: (depth .*)', txt[v]); print(f'  {v} {m.group(1)[:120] if m else ""}')
for t1 in dict.fromkeys([cb, ca]):
    for v in ('before', 'after'):
        L, nd = best(v, t1)
        tag = 'CHOISI' if (v == 'before' and t1 == cb) or (v == 'after' and t1 == ca) else 'non retenu'
        if nd is None: print(f'-- [{v}] T1 « {t1} » absent des niveaux sondés'); continue
        print(f'-- [{v}] T1 « {t1} » ({tag}), niveau {L}')
        print(lib.chain(nd))
