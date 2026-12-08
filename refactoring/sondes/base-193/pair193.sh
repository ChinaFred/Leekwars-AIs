#!/bin/bash
# Fiche 193 (comme pair192.sh) : vidages de l'état de départ (A, f7d6647, comme F190b) et du build de la fiche (N) à un tour, puis
# décomposition terme par terme. bash pair193.sh <combat> <poireau> <tour>
M=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f193
cd $M
mkdir -p dumps
[ -s dumps/$1-$3-$2-A.jsonl ] || node dumpturn.mjs $M/builds/A/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-A.jsonl > /dev/null
[ -s dumps/$1-$3-$2-N.jsonl ] || node dumpturn.mjs $M/builds/N/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-N.jsonl > /dev/null
python3 -I decomp.py dumps/$1-$3-$2-A.jsonl dumps/$1-$3-$2-N.jsonl $3 F190 N193
