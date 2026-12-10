#!/bin/bash
# Fiche 200 : copie instrumentée d'un dist/ (comme f199/mkbuild199.sh, sans la copie profilée). bash mkbuild200.sh <nom> <dist>
set -e
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f200
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_197c31b3-6ed-4
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $2 $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
