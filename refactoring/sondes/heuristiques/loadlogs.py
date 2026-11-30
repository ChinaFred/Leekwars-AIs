"""Chargement autonome de l'archive : tours de poireau (segmentes par les marqueurs BOOK TURN START/END) avec leurs lignes."""
import json, os, re, pickle
DATA='/home/user/Leekwars-AIs/LWGarden/Data'
def publications():
    return json.load(open(os.path.join(DATA,'publications.json')))
def version_of(pubs, account, date):
    best=None
    for p in pubs:
        if p.get('account')==account and p['published_at']<=date and (best is None or p['published_at']>best['published_at']): best=p
    return best
def fights():
    out=[]
    for fid in sorted(os.listdir(os.path.join(DATA,'fights'))):
        folder=os.path.join(DATA,'fights',fid)
        try:
            meta=json.load(open(os.path.join(folder,'meta.json')))
        except Exception: continue
        out.append((int(fid),folder,meta))
    return out
def lines_of(folder):
    """[(action_index, entity, text)] dans l'ordre."""
    try: logs=json.load(open(os.path.join(folder,'logs.json')))
    except Exception: return []
    out=[]
    if not isinstance(logs,dict): return out
    for farmer,by in logs.items():
        if not isinstance(by,dict): continue
        for idx in sorted(by,key=lambda k:int(k)):
            for row in by[idx]:
                if isinstance(row,list) and len(row)>=3 and isinstance(row[2],str):
                    out.append((int(idx),row[0],row[2]))
    return out
def leek_turns(folder):
    """Tours avec livre : dict(entity, start_idx, lines) entre BOOK TURN START et END (END inclus + lignes Operations/RAM suivantes)."""
    turns=[]; cur=None
    for idx,ent,text in lines_of(folder):
        for part in text.split('\n'):
            s=part.strip()
            if not s: continue
            if 'BOOK TURN START' in s:
                cur={'entity':ent,'idx':idx,'lines':[],'ended':False}; turns.append(cur); continue
            if cur is None: continue
            if cur['ended']:
                if s.startswith('Operations:') or s.startswith('RAM:'): cur['lines'].append(s)
                continue
            if 'BOOK TURN END' in s: cur['ended']=True; continue
            if ent==cur['entity']: cur['lines'].append(s)
    return turns
HIST=re.compile(r"^\[History\] T(\d+) TP (-?\d+)/(-?\d+) MP (-?\d+)/(-?\d+) dealt (-?\d+) taken (-?\d+) passive (\d+)(?: \| ?(.*))?$", re.S)
def hist(turn):
    for l in turn['lines']:
        m=HIST.match(l)
        if m: return dict(turn=int(m[1]),tp_used=int(m[2]),tp=int(m[3]),mp_used=int(m[4]),mp=int(m[5]),dealt=int(m[6]),taken=int(m[7]),passive=int(m[8]),actions=(m[9] or '').strip())
    return None
def fight_data(folder):
    f=json.load(open(os.path.join(folder,'fight.json')))
    return f
