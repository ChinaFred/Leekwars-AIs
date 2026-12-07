#!/bin/bash
# Variante « la vie du bulbe lit son contact » (builds3/headlc), états réels v34-v35 ; un seul processus node à la fois.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes
F36=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36
O=$S/dist/runs_lifec
mkdir -p $O
for fid in "$@"; do
  timeout 1200 node $S/dist/tools/probe_lifec.mjs $S/builds3/headlc/dist $F36/$fid GrosPoivreau > $O/$fid.jsonl 2> $O/$fid.err
done
echo done > $O/DONE
