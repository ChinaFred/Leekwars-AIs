#!/bin/bash
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes
until [ -f $S/runs_grid/ALLDONE ]; do sleep 10; done
node /home/user/Leekwars-AIs/node_modules/typescript/bin/tsc -p $S/builds/151eb40/tree/tsconfig.json --noEmit false --outDir $S/builds/151eb40/dist > $S/runs33/tsc.log 2>&1
while read fid dir; do
  timeout 1200 node $S/tools/probe.mjs $S/builds/151eb40/dist $dir/$fid GrosPoivreau $S/touch/$fid.json > $S/runs33/$fid.jsonl 2> $S/runs33/$fid.err
done < $S/v33fights.txt
echo done > $S/runs33/ALLDONE
