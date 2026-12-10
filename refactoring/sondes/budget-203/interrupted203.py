"""Fiche 203 : tours interrompus d'un poireau dans les journaux réels (début de tour sans ligne `Operations:` avant le tour suivant), par version
(« Version : N ») et maximum ; la dernière ligne écrite situe la coupure. python3 -I interrupted203.py <nom> <dossier>..."""
import json, os, re, sys, collections
name = sys.argv[1]
count = collections.Counter()
cut = collections.defaultdict(list)
for d in [a for a in sys.argv[2:] if not a.startswith("--")]:
    for f in sorted(os.listdir(d)):
        p = os.path.join(d, f, 'logs.json')
        if not f.isdigit() or not os.path.exists(p): continue
        s = open(p).read()
        if name not in s: continue
        mv = re.search(r'Version : (\d+) \(', s)
        if mv is None: continue
        v = int(mv.group(1))
        logs = json.loads(s)
        for farmer, actions in logs.items():
            if not isinstance(actions, dict): continue
            me = None
            for k in actions:
                for e in actions[k]:
                    if len(e) > 2 and isinstance(e[2], str) and e[2].startswith(f'Profil {name}_'): me = e[0]
            if me is None: continue
            turns = []
            for k in sorted(actions, key=int):
                for e in actions[k]:
                    if e[0] != me or len(e) < 3 or not isinstance(e[2], str): continue
                    if 'TURN START' in e[2]: turns.append([None, None, int(k)])
                    elif turns:
                        m = re.match(r'Operations: (\d+)/(\d+)', e[2])
                        if m: turns[-1][0] = int(m.group(2))
                        turns[-1][1] = e[2][:140]
            mx = next((t[0] for t in turns if t[0] is not None), None)
            for i, t in enumerate(turns):
                count[(v, mx, 'tours')] += 1
                # Le dernier tour du combat peut finir sans ligne (combat gagné ou perdu pendant le tour) : compté à part.
                if t[0] is None:
                    key = (v, mx, 'interrompu' if i < len(turns) - 1 else 'dernier sans ligne')
                    count[key] += 1
                    cut[key].append((f, i + 1, t[1]))
for k in sorted(count, key=str): print(k, count[k])
if '--show' in sys.argv:
    for k, v in cut.items():
        if k[2] != 'tours':
            for x in v: print(k, x)
