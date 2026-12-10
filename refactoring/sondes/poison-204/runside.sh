#!/bin/bash
# Fiche 204 : rejoue un côté (build instrumenté) sur les trois échantillons de la fiche 201 : v43 riche en poison (49 combats), v40 à v42, banc v33 à v39.
# bash runside.sh <côté> [jobs]
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f204
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_74cb62b1-c17-1
H=/home/user/Leekwars-AIs/LWGarden/Data/hq-fights
X=$1
J=${2:-4}
cd $D
SIDES=$X=$D/builds/$X/dist-hi
F=55587931,55587932,55587935,55587937,55587942,55587952,55587953,55587956,55587958,55588002,55588003,55588004,55588006,55588008,55610367,55610388,55610398,55613783,55624651,55624652,55624654,55624656,55624746,55624749,55624773,55625195,55625196,55625197,55625200,55627310,55627311,55627316,55627318,55627320,55627321,55627339,55627340,55627342,55627343,55627346,55627347,55627349,55627351,55627400,55627414,55635204,55635205,55635209,55657391
VERSIONS= FIGHTS=$F JOBS=$J node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $D/$X-v43p.jsonl $SIDES $H >> $D/$X-v43p.log 2>&1
echo "v43p exit $?" >> $D/$X-v43p.log
VERSIONS=40,41,42 JOBS=$J node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $D/$X-r42.jsonl $SIDES $H >> $D/$X-r42.log 2>&1
echo "r42 exit $?" >> $D/$X-r42.log
VERSIONS=33,34,35,36,37,38,39 FIGHTS=55427139 JOBS=$J node $D/bench186.mjs $W $S/f185/bcache/items.json $S/f185/bcache/functions.json $D/$X-bench.jsonl $SIDES $S/fights36 $S/fights39 $H >> $D/$X-bench.log 2>&1
echo "bench exit $?" >> $D/$X-bench.log
