#!/bin/bash
# Fiche 195 : copie instrumentée d'un dist/ (crochets __chosen119 et __chain186, vidage du faisceau), comme f193/mkbuild193.sh.
# bash mkbuild.sh <nom> <dist>
set -e
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f195
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_02cacdc7-039-2
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $2 $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
python3 -I $D/beamdump.py $B/dist-hi $B/dist-hid
