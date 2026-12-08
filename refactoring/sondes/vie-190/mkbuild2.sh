#!/bin/bash
# Fiche 190 : comme mkbuild.sh, mais depuis un dist/ compilé hors du worktree (prototype de la 177 sur l'état d'arrivée). bash mkbuild2.sh <nom> <dist>
set -e
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f190
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_21f20d6d-875-1
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $2 $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
