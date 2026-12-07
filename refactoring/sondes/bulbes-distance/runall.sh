#!/bin/bash
# Un seul processus node à la fois : combats rejoués l'un après l'autre.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes
F36=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36
FHQ=/home/user/Leekwars-AIs/LWGarden/Data/hq-fights
O=$S/dist/runs
mkdir -p $O
tag=$1; shift
for fid in "$@"; do
  case $fid in
    554878*) b=ad5cf35; d=$F36 ;;
    554890*) b=95d0d4d; d=$F36 ;;
    *) b=151eb40; d=$FHQ ;;
  esac
  timeout 2400 node $S/dist/tools/probe_dist.mjs $S/builds3/$b/dist $d/$fid GrosPoivreau > $O/$fid.jsonl 2> $O/$fid.err
done
echo done > $O/DONE_$tag
