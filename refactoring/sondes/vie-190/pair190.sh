#!/bin/bash
# Fiche 190 (comme pair.sh de la 177) : vidages V40 (build de base) et F190 d'un tour, puis décomposition. bash pair190.sh <combat> <poireau> <tour>
M=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f190
cd $M
mkdir -p dumps
[ -d builds/base/dist-hid ] || python3 -I beamdump.py builds/base/dist-hi builds/base/dist-hid > /dev/null
[ -d builds/f190a/dist-hid ] || python3 -I beamdump.py builds/f190a/dist-hi builds/f190a/dist-hid > /dev/null
[ -s dumps/$1-$3-$2-V40.jsonl ] || node dumpturn.mjs $M/builds/base/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-V40.jsonl > /dev/null
[ -s dumps/$1-$3-$2-F190.jsonl ] || node dumpturn.mjs $M/builds/f190a/dist-hid $1 $2 $3 $M/dumps/$1-$3-$2-F190.jsonl > /dev/null
python3 -I decomp.py dumps/$1-$3-$2-V40.jsonl dumps/$1-$3-$2-F190.jsonl $3 V40 F190
