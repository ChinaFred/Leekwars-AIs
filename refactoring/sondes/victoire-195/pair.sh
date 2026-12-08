#!/bin/bash
# Fiche 195 (comme f193/pair193.sh) : vidages de la version 41 (L) et du build de la fiche (W) à un tour, puis décomposition terme par terme.
# bash pair.sh <combat> <poireau> <tour>
M=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f195
cd $M
mkdir -p dumps
[ -s dumps/$1-$3-$2-L.jsonl ] || node dumpturn.mjs $M/builds/L/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-L.jsonl > /dev/null
[ -s dumps/$1-$3-$2-W.jsonl ] || node dumpturn.mjs $M/builds/W/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-W.jsonl > /dev/null
python3 -I decomp.py dumps/$1-$3-$2-L.jsonl dumps/$1-$3-$2-W.jsonl $3 L41 W195
