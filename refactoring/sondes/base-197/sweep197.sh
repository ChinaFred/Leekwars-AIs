#!/bin/bash
# Fiche 197 : rejoue les 3 tours repères avec la base de la prime KB (constante) et KS (pente sur la part) : bash sweep197.sh <KB> <KS>
D=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/f197
for spec in 55583951:6 55583949:5 55586427:3; do
  f=${spec%:*}; t=${spec#*:}
  KB=$1 KS=$2 node $D/dumpturn194.mjs $D/builds/KB/dist-dump $f GrosPoivreau $t $D/dumps/KB$1-$2-$f.jsonl > /dev/null &
done
wait
for spec in 55583951:6 55583949:5 55586427:3; do
  f=${spec%:*}; t=${spec#*:}
  echo "KB=$1 KS=$2 $f T$t : $(python3 -I $D/showdump.py $D/dumps/KB$1-$2-$f.jsonl $t 1 | sed -n '2,3p' | cut -c1-200 | tr '\n' ' ')"
done
