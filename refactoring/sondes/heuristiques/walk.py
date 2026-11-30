"""Parcours autonome de fight.json : par tour de mes poireaux (non invoqués), PV au début, effets actifs, puces lancées, dégâts par coup."""
import sys, json, os, re, pickle
sys.path.insert(0,os.path.dirname(os.path.abspath(__file__)))
from loadlogs import *
CH=json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),'dl/chips.json')))['chips']
TPL={v['template']:v for v in CH.values()}
DMG={101,108,109,110,111}
def walk(fid,folder,meta):
    f=fight_data(folder); d=f['data']; leeks={l['id']:dict(l) for l in d['leeks']}
    farmer=meta.get('farmer_id')
    mine={i for i,l in leeks.items() if l.get('farmer')==farmer and not l.get('summon')}
    life={i:l['life'] for i,l in leeks.items()}; maxlife=dict(life)
    effects={}   # logid -> dict(target, eff, value, turns, item, caster)
    summoner={}
    turns=[]; cur=None; actor=None; tn=1; pending=None
    for idx,a in enumerate(d['actions']):
        if not isinstance(a,list) or not a: continue
        k=a[0]
        if k==6: tn=a[1]
        elif k==7:
            actor=a[1]; cur=None
            if actor in mine:
                cur={'fight':fid,'turn':tn,'id':actor,'name':leeks[actor]['name'],'idx':idx,'life0':life[actor],'maxlife':maxlife[actor],
                     'chips':[],'weapons':0,'hits':[],'says':0,'first_action':None,'eff0':None,'moved':0}
                turns.append(cur)
        elif k==9:
            # [9, caster, id, cell, ...]
            if len(a)>2:
                summoner[a[2]]=a[1]
                if a[2] not in life:
                    life[a[2]]=0
        elif k==303:
            effects.pop(a[1],None)
        elif k in (301,302):
            effects[a[2]]={'item':a[1],'caster':a[3],'target':a[4],'eff':a[5],'value':a[6],'turns':a[7],'kind':k}
        elif k==304:
            if a[1] in effects: effects[a[1]]['value']=a[2]
        elif k in DMG:
            tgt=a[1]; life[tgt]=life.get(tgt,0)-a[2]
            if cur is not None and tgt not in mine and leeks.get(tgt,{}).get('team')!=leeks[cur['id']]['team']:
                ab=sum(e['value'] for e in effects.values() if e['target']==tgt and e['eff']==6)
                rel=sum(e['value'] for e in effects.values() if e['target']==tgt and e['eff']==5)
                cur['hits'].append((tgt,a[2],k,ab,rel,cur['chips'][-1] if cur.get('last')=='chip' and cur['chips'] else 'weapon'))
        elif k==103:
            life[a[1]]=life.get(a[1],0)+a[2]
        elif k==104:
            life[a[1]]=life.get(a[1],0)+a[2]; maxlife[a[1]]=maxlife.get(a[1],0)+a[2]
        elif k==107:
            maxlife[a[1]]=maxlife.get(a[1],0)-a[2]
        if cur is not None:
            if cur['eff0'] is None and k not in (7,303,110,111,5,304,306,307,308,309,103,101):
                cur['eff0']=[dict(e) for e in effects.values() if e['target']==cur['id']]
            if k==12:
                cur['chips'].append(TPL.get(a[1],{}).get('name',str(a[1]))); cur['last']='chip'
            elif k==16:
                cur['weapons']+=1; cur['last']='weapon'
            elif k==203: cur['says']+=1
            elif k==10 and a[1]==cur['id']: cur['moved']+=len(a[3])
            elif k==8 and a[1]==cur['id']:
                if cur['eff0'] is None: cur['eff0']=[dict(e) for e in effects.values() if e['target']==cur['id']]
                cur['end']=idx; cur['life1']=life[cur['id']]
                cur['enemy_life']={i:life[i] for i,l in leeks.items() if l['team']!=leeks[cur['id']]['team'] and life.get(i,0)>0}
    return turns,f
if __name__=='__main__':
    rows=pickle.load(open('rows.pkl','rb'))
    by=defaultdict=None
    idxmap={}
    for t in rows: idxmap.setdefault(t['fight'],[]).append(t)
    out=[]
    for fid,folder,meta in fights():
        if fid not in idxmap: continue
        ts,f=walk(fid,folder,meta)
        logt=idxmap[fid]
        # appariement par numero de tour (History) et nom
        key={}
        for lt in logt:
            if lt['hist']: key[(lt['name'],lt['hist']['turn'])]=lt
        for t in ts:
            lt=key.get((t['name'],t['turn']))
            t['log']=lt; t['winner']=f.get('winner'); t['version']=lt['version'] if lt else None
            out.append(t)
    pickle.dump(out,open('walk.pkl','wb'))
    print('tours parcourus',len(out),'apparies',sum(1 for t in out if t['log']))
