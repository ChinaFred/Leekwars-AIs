#!/bin/bash
# Fiche 119 : décisions du commit 2 (C2) et du prototype de la 177 porté sur lui (K, Kc), sans auto-validation (reprise du banc 1), v29 à v36.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f119
B=$S/bench
cd $B
mkdir -p out3
export RUNNER=run-fight119.mjs
SIDES="C2=$S/dist-c2-h K=$S/p177/var-K-h Kc=$S/p177/var-Kc-h"
export KASSBI_FIGHTS=/home/user/Leekwars-AIs/LWGarden/Data/hq-fights
export INDEX=$B/index-hq.json
for v in 6fc2e34 8d17b57 5b0c33d fc603c3 151eb40; do
  [ -e out3/$v.done ] && continue
  node bench119.mjs $v out3/$v.jsonl 2 $SIDES --novalid > out3/$v.log 2>&1 && touch out3/$v.done
done
[ -e out3/5dfbcdf.done ] || { node bench119.mjs 5dfbcdf out3/5dfbcdf.jsonl 2 $SIDES --novalid --fights 55408667 > out3/5dfbcdf.log 2>&1 && touch out3/5dfbcdf.done; }
export KASSBI_FIGHTS=$S/../fights36
export INDEX=$B/index-36.json
for v in ad5cf35 95d0d4d cd3be2c; do
  [ -e out3/$v.done ] && continue
  node bench119.mjs $v out3/$v.jsonl 2 $SIDES --novalid > out3/$v.log 2>&1 && touch out3/$v.done
done
echo fini > out3/all.done
