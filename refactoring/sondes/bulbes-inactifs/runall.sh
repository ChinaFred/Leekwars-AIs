#!/bin/bash
# Un seul processus node à la fois.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes
F=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36
for fid in 55487809 55487810 55487811 55487812 55487813 55487814 55487815 55487817 55487818; do
  timeout 1200 node $S/tools/probe.mjs $S/builds/ad5cf35/dist $F/$fid GrosPoivreau $S/touch/$fid.json > $S/runs/$fid.jsonl 2> $S/runs/$fid.err
done
for fid in 55489057 55489058 55489059 55489060 55489061 55489062 55489063 55489065 55489069 55489070 55489071 55489072 55489073 55489074 55489075 55489077 55489078 55489056 55489068; do
  timeout 1800 node $S/tools/probe.mjs $S/builds/95d0d4d/dist $F/$fid GrosPoivreau $S/touch/$fid.json > $S/runs/$fid.jsonl 2> $S/runs/$fid.err
done
echo done > $S/runs/ALLDONE
