#!/bin/bash
# Fiche 186 : profils par fonction des côtés F (état de départ) et V39 sur tout le banc v33 à v39.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f186
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_63a3c531-4c9-1
DIRS="$S/fights36 $S/fights39 /home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
cd $D
VERSIONS=33,34,35,36,37,38,39 FIGHTS=55427139 JOBS=2 node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $D/prof-f.jsonl FP=$D/f-prof $DIRS >> $D/prof-f.log 2>&1
echo "fp exit $?" >> $D/prof-f.log
VERSIONS=33,34,35,36,37,38,39 FIGHTS=55427139 JOBS=2 node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $D/prof-v39.jsonl VP=$D/v39-prof $DIRS >> $D/prof-v39.log 2>&1
echo "vp exit $?" >> $D/prof-v39.log
