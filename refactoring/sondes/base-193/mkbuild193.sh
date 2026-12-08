#!/bin/bash
# Fiche 193 : copie instrumentée d'un dist/ (crochets __chosen119 et __chain186, vidage du faisceau), comme f192/mkbuild192.sh.
# bash mkbuild193.sh <nom> <dist>
set -e
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f193
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_918d3ebc-88b-1
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $2 $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
python3 -I $D/beamdump.py $B/dist-hi $B/dist-hid
