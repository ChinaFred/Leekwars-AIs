#!/bin/bash
# Banc de la fiche 119, passage 1 : état de départ (BASE) contre commit 1 (C1), combats v29 à v36, un rejeu à la fois (2 processus node).
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f119
B=$S/bench
cd $B
export KASSBI_FIGHTS=/home/user/Leekwars-AIs/LWGarden/Data/hq-fights
export INDEX=$B/index-hq.json
for v in 6fc2e34 8d17b57 5b0c33d fc603c3 151eb40; do
  [ -e out/$v.done ] && continue
  node bench119.mjs $v out/$v.jsonl 1 BASE=$S/dist-base C1=$S/dist-c1 > out/$v.log 2>&1 && touch out/$v.done
done
export KASSBI_FIGHTS=$S/../fights36
export INDEX=$B/index-36.json
for v in ad5cf35 95d0d4d cd3be2c; do
  [ -e out/$v.done ] && continue
  node bench119.mjs $v out/$v.jsonl 1 BASE=$S/dist-base C1=$S/dist-c1 > out/$v.log 2>&1 && touch out/$v.done
done
echo fini > out/all.done
