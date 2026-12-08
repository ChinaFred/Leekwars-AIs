#!/bin/bash
# Fiche 177 relancée sur la version 40 : copie le dist/ du worktree (prototype appliqué, npm run build fait), crochets __chosen119 et __chain186,
# instrumentation. bash mkbuild.sh <nom>
set -e
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177v40
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_7787a12c-ebc-1
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $W/dist $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
