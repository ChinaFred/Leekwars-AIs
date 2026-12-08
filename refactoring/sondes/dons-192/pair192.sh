#!/bin/bash
# Fiche 192 (comme pair190.sh) : vidages de l'état d'arrivée (A, F190b) et d'une variante (B ou C) à un tour, puis décomposition.
# bash pair192.sh <combat> <poireau> <tour> <B|C>
M=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f192
cd $M
mkdir -p dumps
[ -s dumps/$1-$3-$2-A.jsonl ] || node dumpturn.mjs $M/builds/A/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-A.jsonl > /dev/null
[ -s dumps/$1-$3-$2-$4.jsonl ] || node dumpturn.mjs $M/builds/$4/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-$4.jsonl > /dev/null
python3 -I decomp.py dumps/$1-$3-$2-A.jsonl dumps/$1-$3-$2-$4.jsonl $3 F190 $4
