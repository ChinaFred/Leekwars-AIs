#!/bin/bash
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes
F=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36
run() { timeout 2400 node $S/tools/probe_grid.mjs $S/builds2/$1/dist $F/$2 $3 - > $S/runs_grid/$2_$3.jsonl 2> $S/runs_grid/$2_$3.err; }
for fid in 55487809 55487810 55487811 55487812 55487813 55487814 55487815 55487817 55487818; do run ad5cf35 $fid GrosPoivreau; done
for fid in 55489057 55489058 55489059 55489060 55489061 55489062 55489063 55489065 55489069 55489070 55489071 55489072 55489073 55489074 55489075 55489077 55489078 55489056 55489068; do run 95d0d4d $fid GrosPoivreau; done
echo gp > $S/runs_grid/GPDONE
for fid in 55487843 55487844 55487845 55487846 55487847 55487848 55487850 55487851 55487852 55487853; do run ad5cf35 $fid Kassbi; done
for fid in 55489244 55489247 55489248 55489249 55489250 55489251 55489253 55489243 55489246 55489252; do run 95d0d4d $fid Kassbi; done
echo done > $S/runs_grid/ALLDONE
