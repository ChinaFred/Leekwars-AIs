import sys
sys.argv = ['mkvar.py', '__none__']
src = open('/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32/mkvar.py').read()
src = src.split('for name in (sys.argv[1:] or V):')[0]
exec(src)
make('c_flee_sup', [(BEAM, flee_old, "step.retreat && step.allyAid === null && step.summon === null")])
print('made c_flee_sup')
