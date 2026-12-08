#!/bin/bash
# Fiche 190 : unl.mjs sur chaque combat des fixtures du dépôt (v40 contre 190, sans compteur d'ops). bash unlall.sh <sortie>
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f190
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_21f20d6d-875-1
cd $D
for f in $(ls $W/tests/fixtures/fights/); do
	timeout 900 node unl.mjs $D/builds/base/dist $D/builds/f190b/dist $f >> $1 2>&1
	echo "fini $f $?" >> $1
done
