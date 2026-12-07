#!/bin/bash
# Tours repères de la fiche 178, rejoués sur la mémoire réelle (builds hybrides) : lm/<combat>-<tour>-<variante>.txt ; 3 processus node au plus.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f178
export KASSBI_FIGHTS=/home/user/Leekwars-AIs/LWGarden/Data/hq-fights
export WIDTH=900
mkdir -p $S/lm
cat > $S/lm/list.txt <<'EOF'
55452070 GrosPoivreau 10
55449964 GrosPoivreau 12
55449885 GrosPoivreau 6
55456007 GrosPoivreau 3
55452080 GrosPoivreau 4
55452112 Kassbi 2
55452059 GrosPoivreau 2
55451887 GrosPoivreau 3
55452060 GrosPoivreau 3
55451489 GrosPoivreau 11
EOF
for v in B M O; do while read id name round; do echo "$id $name $round $v"; done < $S/lm/list.txt; done |
  xargs -P 3 -L 1 bash -c 'node '$S'/probe.mjs '$S'/var-$3-h/dist $0 $1 $2 > '$S'/lm/$0-$2-$3.txt 2>&1'
