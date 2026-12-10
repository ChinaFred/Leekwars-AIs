#!/bin/bash
# Fiche 203 : banc (f199/bench186.mjs) sur les combats FIGHTS ou les versions VERSIONS. bash benchside203.sh <côtés label=dist,...> <sortie.jsonl>
# RUNNER=.../run194.mjs pour le profil par fonction (build dist-hip) ; MAXOPS force le maximum ; LEEKS, TEAM filtrent.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f203
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_4b4affdb-8ed-2
DIRS=${DIRS:-"$S/fights36 $S/fights39 /home/user/Leekwars-AIs/LWGarden/Data/hq-fights"}
cd $D
VERSIONS=${VERSIONS-} FIGHTS=${FIGHTS:-} JOBS=${JOBS:-2} node $S/f199/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $2 $1 $DIRS >> $2.log 2>&1
echo "exit $?" >> $2.log
