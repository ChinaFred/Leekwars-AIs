#!/bin/bash
# Fiche 177 relancée sur la v40 : décomposition de chaque mise à mort du tour joué perdue (ou sûre devenue P) contre la v40, par variante.
M=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f177v40
while read id name round sides; do
  for s in ${sides//,/ }; do
    echo "=== $id T$round $name ($s)"
    bash $M/pair.sh $id $name $round $s
  done
done <<'EOF'
55487848 Kassbi 6 Kc,K
55489073 GrosPoivreau 2 Kc
55528838 GrosPoivreau 5 Kc,K
55451727 GrosPoivreau 3 Kc
55452064 GrosPoivreau 7 Kc,K
55452514 GrosPoivreau 2 Kc,K
55487850 Kassbi 9 Kc,K
55489074 GrosPoivreau 4 Kc
55528910 Kassbi 25 K
55528911 Kassbi 17 Kc,K
55451518 GrosPoivreau 10 Kc,K
55451801 GrosPoivreau 3 K
55451887 AIcoleek 3 Kc,K
55451909 GrosPoivreau 4 K
55452107 Kassbi 4 Kc,K
55452509 GrosPoivreau 3 K
55452512 GrosPoivreau 5 K
EOF
