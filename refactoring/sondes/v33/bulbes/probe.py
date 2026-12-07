import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import json, recon
fid, start = sys.argv[1], int(sys.argv[2])
# rejoue process mais garde l'état
p=f"{recon.D}/{fid}"
fight=json.load(open(f"{p}/fight.json")); d=fight['data']
cells, byxy = recon.build(d['map'])
orig = recon.analyse_turn
keep = {}
def hook(t, c, b):
    if t['start'] == start: keep['t'] = dict(t); keep['state'] = t['state']
    return orig(t, c, b)
recon.analyse_turn = hook
recon.process(fid)
t = keep['t']; st = keep['state']
print('bulb', t['id'], t['model'], 'cell0', t['cell0'], cells[t['cell0']]['x'], cells[t['cell0']]['y'], 'MP', t['MP'], 'TP', t['TP'], 'cds', t['cds'], 'cell1', t.get('cell1'))
for i, v in st.items(): print('  ent', i, v[7], 'cell', v[0], (cells[v[0]]['x'], cells[v[0]]['y']), 'life', v[1], '/', v[2], 'team', v[3], 'abs', v[6], 'rel', v[5])
occ = {v[0] for v in st.values()}
z = recon.reach(cells, byxy, t['cell0'], t['MP'], occ - {t['cell0']})
cid = int(sys.argv[3]); ch = recon.CAT[str(cid)]; tgt = int(sys.argv[4])
tc = st[tgt][0]
for c, steps in sorted(z.items(), key=lambda x: x[1]):
    o = (occ - {t['cell0']}) | {c}
    r = recon.range_ok(cells, c, tc, ch); l = recon.los(cells, byxy, c, tc, o) if r else None
    print('   cell', c, (cells[c]['x'], cells[c]['y']), 'steps', steps, 'dist', recon.md(cells, c, tc), 'range', r, 'los', l)
