#!/bin/bash
# Fiche 194 : banc v33 à v39 (comme benchside.sh) avec les crochets de garde (run194g.mjs), côté N seul (gardes notées, non appliquées).
# bash guardbench.sh <sortie.jsonl>
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f194
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_02cacdc7-039-1
DIRS="$S/fights36 $S/fights39 /home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
cd $D
RUNNER=$D/run194g.mjs VERSIONS=${VERSIONS-33,34,35,36,37,38,39} FIGHTS=${FIGHTS:-55427139} JOBS=${JOBS:-1} node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $1 N=$D/builds/N/dist-hi $DIRS >> $1.log 2>&1
echo "guard exit $?" >> $1.log
