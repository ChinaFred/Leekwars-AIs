#!/bin/bash
# Fiche 177 relancée sur la v40 : vidages V40 et <côté> (défaut K) d'un tour, puis décomposition. bash pair.sh <combat> <poireau> <tour> [côté]
M=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177v40
B=${4:-K}
cd $M
[ -s dumps/$1-$3-$2-V40.jsonl ] || node dumpturn.mjs $M/builds/V40/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-V40.jsonl > /dev/null
[ -s dumps/$1-$3-$2-$B.jsonl ] || node dumpturn.mjs $M/builds/$B/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-$B.jsonl > /dev/null
python3 -I decomp.py dumps/$1-$3-$2-V40.jsonl dumps/$1-$3-$2-$B.jsonl $3 V40 $B
