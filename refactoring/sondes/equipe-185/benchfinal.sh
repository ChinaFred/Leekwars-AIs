#!/bin/bash
# Fiche 185 : banc final. 1) côté F (état final : chance P + équipe + correctif P = 1) sur toutes les unités v33 à v39 ;
# 2) côtés V39 et START sur les unités qui leur manquent.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
F=$S/f185
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_c4550fdb-0db-1
DIRS="$S/fights36 $S/fights39 /home/user/Leekwars-AIs/LWGarden/Data/hq-fights"
cd $F
VERSIONS=33,34,35,36,37,38,39 FIGHTS=55427139 JOBS=2 node $F/bench185.mjs $W $F/bcache/items.json $F/bcache/functions.json $F/bench-f.jsonl F=$F/builds/f/dist-hi $DIRS >> $F/bench-f.log 2>&1
echo "f exit $?" >> $F/bench-f.log
VERSIONS=33,34,35,36,37,38,39 FIGHTS=55427139 JOBS=2 node $F/bench185.mjs $W $F/bcache/items.json $F/bcache/functions.json $F/bench-base.jsonl V39=$F/v39-hi,START=$F/start-hi $DIRS >> $F/bench-base.log 2>&1
echo "base exit $?" >> $F/bench-base.log
