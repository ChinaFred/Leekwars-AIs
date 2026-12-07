#!/bin/bash
# Bancs de la fiche 177, l'un après l'autre : le banc et 1 rejeu à la fois (2 processus node au plus).
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177
mkdir -p $S/out2
cd $S
export KASSBI_FIGHTS=/home/user/Leekwars-AIs/LWGarden/Data/hq-fights
export INDEX=$S/index-hq.json
for v in fc603c3 151eb40 6fc2e34 8d17b57 5b0c33d 5dfbcdf 8806e96; do
  [ -e out2/$v.done ] && continue
  node bench177.mjs $v out2/$v.jsonl 1 N=$S/var-N/dist Kc=$S/var-Kc/dist K=$S/var-K/dist > out2/$v.log 2>&1 && touch out2/$v.done
done
export KASSBI_FIGHTS=$S/../fights36
export INDEX=$S/index-36.json
for v in ad5cf35 95d0d4d; do
  [ -e out2/$v.done ] && continue
  node bench177.mjs $v out2/$v.jsonl 1 N=$S/var-N/dist Kc=$S/var-Kc/dist K=$S/var-K/dist > out2/$v.log 2>&1 && touch out2/$v.done
done
echo fini > out2/all.done
