# Rejoue en lot les tours réels (positions du journal) et compare le hors-planification modélisé au mesuré.
import json, subprocess, sys, concurrent.futures as cf
turns = [t for t in json.load(open('turns.json')) if 'origin' in t and 'ops' in t and 'planning' in t and t.get('pairs') is not None]
dist = sys.argv[1] if len(sys.argv) > 1 else 'inst/dist'
out_path = sys.argv[2] if len(sys.argv) > 2 else 'batch.json'
kit = sys.argv[3] if len(sys.argv) > 3 else 'own'
mode = sys.argv[4] if len(sys.argv) > 4 else ''
cds = sys.argv[5] if len(sys.argv) > 5 else ''
def run(t):
    cmd = ['node', 'replay_turn.mjs', str(t['fight']), f"{t['origin'][0]},{t['origin'][1]}", f"{t['enemy'][0]},{t['enemy'][1]}", str(max(2, t['n'])), dist, kit, mode, cds]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=240)
        return {'real': t, 'model': json.loads(r.stdout.strip().split('\n')[-1])}
    except Exception as e:
        return {'real': t, 'error': str(e)[:200]}
with cf.ThreadPoolExecutor(8) as ex: res = list(ex.map(run, turns))
json.dump(res, open(out_path, 'w'))
ok = [r for r in res if 'model' in r]
print(len(turns), 'tours,', len(ok), 'rejoués,', len(res) - len(ok), 'erreurs')
