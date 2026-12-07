"""Choix du tour 1 par build (avant fd51d9c, après 7d5a9c6, variantes 178 sur après et sur avant) : python3 table.py [builds...]
Une ligne par tour de turns.txt : dégâts, danger et score d'étape du choix ; ≠N : tours d'avant ce tour où le build a quitté le choix réel."""
import re, sys
B = '/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/brief176'
builds = sys.argv[1:] or ['before', 'after', '178', '178b']
RX = re.compile(r'\| \[Book\] chosen: \[(\d+>\d+) (.*?) dmg ([\d.]+) heal ([\d.]+) (?:allies [-\d.]+ \([-\d.]+\) )?danger ([\d.e+-]+) s (-?[\d.]+)')
for line in open(B + '/turns.txt'):
    fid, name, rnd = line.split()
    cells = []
    for v in builds:
        t = open(f'{B}/runs/{fid}-{rnd}-{v}.txt').read()
        m = RX.search(t); div = len(re.findall(r'^T\d+ ≠', t, re.M))
        life = re.search(r'"startLife":\s*([\d.]+)', '')
        cells.append('-' if m is None else f"{m.group(2)[:34]:34} d{float(m.group(3)):5.0f} x{float(m.group(5)):5.0f}{' ≠%d' % div if div else ''}")
    print(f'{fid}:{rnd:>2} {name[:5]:5} | ' + ' | '.join(cells))
