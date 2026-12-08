#!/bin/bash
# Fiche 194 : lance un test du dépôt sur un build (dist) donné, assertions de travail et d'empreinte remplacées par un affichage.
# bash eqrun.sh <nom> <dist> <fichier de test> <motif du test>
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f194
W=/home/user/Leekwars-AIs/.claude/worktrees/wf_02cacdc7-039-1
P=$D/eq/$1
rm -rf $P && mkdir -p $P/tests
ln -s $2 $P/dist
ln -s $W/tests/helpers $P/tests/helpers
[ -d $W/tests/data ] && ln -s $W/tests/data $P/tests/data
[ -d $W/tests/fixtures ] && ln -s $W/tests/fixtures $P/tests/fixtures
sed -E 's/^\tassert\.equal\(work, ([0-9]+)\)/\tconsole.log("WORK", work, "attendu", \1)/; s/^\tassert\.equal\(hash\.digest\("hex"\)\.slice\(0, 16\), ("[0-9a-f]+")\)/\tconsole.log("HASH", hash.digest("hex").slice(0, 16), "attendu", \1)/' $W/tests/$3 > $P/tests/$3
cd $P && node --test --test-reporter=spec --test-name-pattern="$4" --import $W/tests/helpers/reference-profiles.mjs tests/$3 2>&1 | grep -E "WORK|HASH|✔|✖|fail|pass" | head -20
