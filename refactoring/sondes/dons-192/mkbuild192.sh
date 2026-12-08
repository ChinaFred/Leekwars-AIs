#!/bin/bash
# Fiche 192 : copie instrumentée d'un dist/ de prototype (crochets __chosen119 et __chain186), comme f190/mkbuild2.sh. bash mkbuild192.sh <nom> <dist>
set -e
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f192
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_165877cc-2a8-1
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $2 $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
