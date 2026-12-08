#!/bin/bash
# Fiche 177 relancée sur la version 40 : banc d'un côté sur tout le banc v33 à v39 (comme f40/benchside.sh). bash benchside.sh <label> <dist> <sortie.jsonl>
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f177v40
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_7787a12c-ebc-1
DIRS="$S/fights36 $S/fights39 /home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
cd $D
VERSIONS=${VERSIONS-33,34,35,36,37,38,39} FIGHTS=${FIGHTS:-55427139} JOBS=${JOBS:-3} node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $3 $1=$2 $DIRS >> $3.log 2>&1
echo "$1 exit $?" >> $3.log
