#!/bin/bash
# Fiche 198 : copie instrumentée d'un dist/ (comme f194/mkbuild.sh). bash mkbuild198.sh <nom> <dist>
set -e
D=${SCRATCH:?dossier scratchpad}/f198
W=${WORKTREE:?worktree de la fiche}
B=$D/builds/$1
rm -rf $B && mkdir -p $B
cp -r $2 $B/dist
python3 -I $D/hook.py $B/dist $B/dist-h
node $D/instr.mjs $W $B/dist-h $B/dist-hi
python3 -I $D/chainhook.py $B/dist-hi
