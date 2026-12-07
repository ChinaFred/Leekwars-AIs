import sys; sys.path.insert(0,'/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/v33/bulbes')
import json, collections, recon
# pour chaque tour B2 (à portée, hors de vue) : la vue revient-elle sans les corps alliés ? sans les corps ennemis ?
want=set(sys.argv[1].split(','))
st=collections.Counter()
orig=recon.analyse_turn
cur={}
def hook(t, cells, byxy):
    orig(t, cells, byxy)
    if not t['ours'] or t['cast'] or t['ready'] is None: return
    diag=t.get('diag',{})
    if not diag: return
    best=max((v[0] for v in diag.values()), key=lambda x:{'hit':2,'los':1,'range':0}[x])
    if best!='los': return
    st_=t['state']; me=t['id']; frm=t['cell0']
    occ_all={v[0] for v in st_.values()}
    occ_en={v[0] for i,v in st_.items() if v[3]!=t['team']}
    z=recon.reach(cells, byxy, frm, t['MP'], occ_all-{frm})
    z_free=recon.reach(cells, byxy, frm, t['MP'], occ_en-{frm})
    def any_shot(zone, occ):
        for cid in t['ready']:
            ch=recon.CAT[str(cid)]
            if recon.kind_of(ch)!='damage': continue
            for eid,v in st_.items():
                if v[3]==t['team'] or v[4]: continue
                for c in zone:
                    if recon.range_ok(cells,c,v[0],ch) and recon.los(cells,byxy,c,v[0],(occ-{frm})|{c}): return True
        return False
    g=(cur['fid'], t['model'])
    st[(g,'B2')]+=1
    if any_shot(z, occ_en): st[(g,'vue rendue sans corps alliés (cases atteignables réelles)')]+=1
    elif any_shot(z_free, occ_en): st[(g,'vue rendue sans corps alliés si chemin libre')]+=1
recon.analyse_turn=hook
for fid in want:
    cur['fid']=fid
    recon.process(fid)
for k,v in sorted(st.items()): print(k,v)
