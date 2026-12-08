#!/bin/bash
# Banc de coût de la fiche 119, commit 2 : état de départ (BASE) contre commit 2 (C2), builds instrumentés, compteur modélisé, v29 à v36.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f119
B=$S/bench
cd $B
mkdir -p outc
export RUNNER=run-fight119.mjs
export KASSBI_FIGHTS=/home/user/Leekwars-AIs/LWGarden/Data/hq-fights
export INDEX=$B/index-hq.json
for v in 6fc2e34 8d17b57 5b0c33d fc603c3 151eb40; do
  [ -e outc/$v.done ] && continue
  node bench119.mjs $v outc/$v.jsonl 1 BASE=$S/dist-base-hi C2=$S/dist-c2-hi --costs --novalid > outc/$v.log 2>&1 && touch outc/$v.done
done
export KASSBI_FIGHTS=$S/../fights36
export INDEX=$B/index-36.json
for v in ad5cf35 95d0d4d cd3be2c; do
  [ -e outc/$v.done ] && continue
  node bench119.mjs $v outc/$v.jsonl 1 BASE=$S/dist-base-hi C2=$S/dist-c2-hi --costs --novalid > outc/$v.log 2>&1 && touch outc/$v.done
done
echo fini > outc/all.done
