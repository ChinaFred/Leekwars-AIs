#!/bin/bash
# Fiche 196 (reprise) : 1) combats v40 à v42 copiés, côtés B (base 3ef0501) et N (fiche 196) ; 2) banc v33 à v39, mêmes côtés.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f196
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_197c31b3-6ed-1
cd $D
SIDES=B=$D/builds/B/dist-hi,N=$D/builds/N/dist-hi
VERSIONS=40,41,42 JOBS=2 node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $D/r43.jsonl $SIDES /home/user/Leekwars-AIs/LWGarden/Data/hq-fights >> $D/r43.jsonl.log 2>&1
echo "r43 exit $?" >> $D/r43.jsonl.log
VERSIONS=33,34,35,36,37,38,39 FIGHTS=55427139 JOBS=2 node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $D/bench43.jsonl $SIDES $S/fights36 $S/fights39 /home/user/Leekwars-AIs/LWGarden/Data/hq-fights >> $D/bench43.jsonl.log 2>&1
echo "bench43 exit $?" >> $D/bench43.jsonl.log
