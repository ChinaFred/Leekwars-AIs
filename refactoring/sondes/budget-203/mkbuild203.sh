#!/bin/bash
# Fiche 203 : copie instrumentée d'un dist/ (crochets __chosen119 et __chain186, comme f199/mkbuild199.sh), puis copie profilée (prof194.py).
# bash mkbuild203.sh <nom> <dist>
set -e
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f203
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_4b4affdb-8ed-2
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $2 $B/dist
python3 -I $S/f199/hook.py $B/dist $B/dist-h
node $S/f199/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $S/f199/chainhook.py $B/dist-hi
python3 -I $S/f199/prof194.py $B/dist-hi $B/dist-hip
