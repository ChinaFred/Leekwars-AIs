import sys, io, contextlib
sys.path.insert(0, '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32')
with contextlib.redirect_stdout(io.StringIO()):
    from metrics import k0s
KEY = [(55449964, 3), (55449964, 5), (55449964, 6), (55449964, 8), (55449964, 9), (55449964, 10), (55449885, 3), (55449885, 9), (55449885, 10), (55449885, 12), (55449885, 13), (55449885, 14), (55449633, 4), (55449633, 8), (55449633, 9)]
VS = ['base', 'c_flee_sup', 'c_flee_all', 'c_flee_all_hit', 'c_hit_05', 'c_no_share', 'pc_defleger_both', 'pc_testoff_both']
cache = {}
def get(v, fid):
    if (v, fid) not in cache: cache[(v, fid)] = k0s(v, fid)
    return cache[(v, fid)]
def short(s):
    if s is None: return '?'
    sup = '+'.join(s.get('supports') or [])
    kind = (s['combo'] or '') + ('+' + sup if sup else '') + ('+' + s['summon']['chip'] if s.get('summon') else '')
    return f"{kind or 'attente'} {s['damage']:.0f}d {s['tp']}PT"
for fid, t in KEY:
    print(f"{fid} T{t:2}: " + " | ".join(f"{v}: {short(get(v, fid).get(t))}" for v in VS))
