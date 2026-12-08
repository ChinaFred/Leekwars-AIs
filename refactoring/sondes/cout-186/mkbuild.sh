#!/bin/bash
# Fiche 186 : copie le dist/ du worktree dans builds/<label>, pose le crochet __chosen119 (avant instrumentation), instrumente, puis pose le
# crochet de chaîne __chain186 (après instrumentation : sans coût modélisé). bash mkbuild.sh <label>
set -e
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f186
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_63a3c531-4c9-1
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $W/dist $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
