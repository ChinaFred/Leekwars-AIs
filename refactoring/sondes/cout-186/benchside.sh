#!/bin/bash
# Fiche 186 : banc d'un côté sur tout le banc v33 à v39. bash benchside.sh <label> <dist-hi> <sortie.jsonl> [costs|none]
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f186
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_63a3c531-4c9-1
DIRS="$S/fights36 $S/fights39 /home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
COSTS=${4:-$S/f185/bcache/functions.json}
cd $D
VERSIONS=${VERSIONS:-33,34,35,36,37,38,39} FIGHTS=${FIGHTS:-55427139} JOBS=${JOBS:-2} node $D/bench186.mjs $W $S/f185/bcache/items.json $COSTS $3 $1=$2 $DIRS >> $3.log 2>&1
echo "$1 exit $?" >> $3.log
