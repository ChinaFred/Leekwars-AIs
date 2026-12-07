"""Version courte de compare.py : python3 short.py <id> <tour>. Une ligne par enchaînement (total, puis par tour simulé : PV, P de mort,
coût de mort, prime de mise à mort, keep, étape pondérée) et l'écart après − avant par terme pour les deux tours 1 retenus."""
import json, re, sys, importlib.util
B = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/brief176'
spec = importlib.util.spec_from_file_location('c', B + '/dec_lib.py'); lib = importlib.util.module_from_spec(spec); spec.loader.exec_module(lib)
fid, rnd = sys.argv[1], sys.argv[2]
def load(v):
    levels = {}; final = None
    for line in open(f'{B}/runs/{fid}-{rnd}-{v}.jsonl'):
        d = json.loads(line)
        if d['kind'] == 'next': levels.setdefault(d['level'], []).append(d['data'])
        if d['kind'] == 'final': final = d['data']
    return {k: v[-1] for k, v in levels.items()}, final
txt = {v: open(f'{B}/runs/{fid}-{rnd}-{v}.txt').read() for v in ('before', 'after')}
lib.W.update({k: float(v) for k, v in re.findall(r'(\w+) ([\d.]+)', re.search(r'profile weights (.*?):', txt['before']).group(1))})
D = {v: load(v) for v in ('before', 'after')}
def chosen(v):
    levels, final = D[v]
    return lib.name((final[0] if final else sorted(levels[max(levels)], key=lambda n: -n['score'])[0])['steps'][0])
def best(v, t1):
    levels, _ = D[v]
    for L in sorted(levels, reverse=True):
        sel = sorted([n for n in levels[L] if lib.name(n['steps'][0]) == t1], key=lambda n: -n['score'])
        if sel: return L, sel[0]
    return None, None
def agg(nd):
    s = dict(total=nd['score'], death=0, kill=0, keep=0, att=0, loss=0, heal=0, summ=0, prog=0, other=0, shield=0)
    for i, st in enumerate(nd['steps']):
        w = lib.TW[min(i, 2)]; t = lib.terms(st)
        for k in ('death', 'kill', 'keep', 'att', 'loss', 'heal', 'summ', 'prog', 'other', 'shield'): s[k] += w * t[k]
    s['rest'] = nd['score'] - sum(lib.TW[min(i, 2)] * (st['score'] + lib.terms(st)['keep']) for i, st in enumerate(nd['steps']))
    return s
def line(nd, L):
    parts = []
    for i, st in enumerate(nd['steps']):
        t = lib.terms(st)
        parts.append(f"T{i + 1}[{lib.name(st)[:48]}] PV{st['startLife']:.0f} x{st['exposed']:.0f} r{(st.get('rate') or 0):.2f} d{st['damage']:.0f}"
                     f"{' P%.2f dc%.0f' % (st['death'], -t['death']) if st.get('lethal') else ''}{' kill%.0f' % t['kill'] if t['kill'] else ''}{' W' if st.get('won') else ''}"
                     f"{' kp%+.0f' % t['keep'] if t['keep'] else ''} s{st['score']:.0f}")
    return f"{nd['score']:.1f} (niv {L}) " + ' | '.join(parts)
cb, ca = chosen('before'), chosen('after')
print(f'### {fid} T{rnd} avant « {cb} »  =>  après « {ca} »')
for v in ('before', 'after'):
    m = re.search(r'\| \[Book\] profile weights.*?: (depth \d[^\n]{0,80})', txt[v]); print(f'  {v}: {m.group(1) if m else ""}')
res = {}
for t1 in [cb, ca]:
    for v in ('before', 'after'):
        L, nd = best(v, t1)
        res[(t1, v)] = None if nd is None else agg(nd)
        print(f"  [{v:6}] {'A' if t1 == cb else 'B'} " + ('absent' if nd is None else line(nd, L)))
def diff(v):
    a, b = res[(cb, v)], res[(ca, v)]
    if a is None or b is None: return 'incomplet'
    return ' '.join(f"{k} {b[k] - a[k]:+.0f}" for k in ('total', 'att', 'kill', 'loss', 'heal', 'shield', 'prog', 'summ', 'death', 'keep', 'other', 'rest') if abs(b[k] - a[k]) >= 0.5)
print('  B − A (après) :', diff('after'))
print('  B − A (avant) :', diff('before'))
