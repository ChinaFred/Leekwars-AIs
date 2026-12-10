#!/bin/bash
# Fiche 198 : banc d'équipe (bench186.mjs) sur les combats FIGHTS ou les versions VERSIONS. bash benchside198.sh <côtés label=dist,...> <sortie.jsonl>
S=${SCRATCH:?dossier scratchpad}
D=$S/f198
W=${WORKTREE:?worktree de la fiche}
DIRS="${FIGHTS:-LWGarden/Data/hq-fights}"
cd $D
VERSIONS=${VERSIONS-} FIGHTS=${FIGHTS:-} JOBS=${JOBS:-2} node $D/bench186.mjs $W $D/bcache/items.json $D/bcache/functions.json $2 $1 $DIRS >> $2.log 2>&1
echo "exit $?" >> $2.log
