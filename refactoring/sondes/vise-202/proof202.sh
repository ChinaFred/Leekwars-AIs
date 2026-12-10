#!/bin/bash
# Fiche 202 (hors dépôt) : lance tests/book-aimed-boost.test.mjs (copie de la fiche 202) contre un autre dist. bash proof202.sh <nom> <dist>
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad
D=$S/f202
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_4b4affdb-8ed-3
P=$D/proof/$1
rm -rf $P
mkdir -p $P/tests
cp -r $2 $P/dist
cp -r $W/tests/helpers $P/tests/helpers
cp $D/wip-202/book-aimed-boost.test.mjs $P/tests/
cp $W/package.json $P/
ln -s $W/node_modules $P/node_modules
cd $P
node --test --test-reporter=spec --import ./tests/helpers/reference-profiles.mjs tests/book-aimed-boost.test.mjs 2>&1 | grep -E "^(✔|✖|ℹ)|AssertionError|Error \[|expected|actual|message" | head -40
