#!/bin/bash
# Un seul processus node à la fois : délai 0 puis 2, combat par combat.
S=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/strat-bulbes
F36=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/fights36
O=$S/dist/runs_moment; mkdir -p $O
for fid in "$@"; do
  for d in 0 2; do
    CONTACT_DELAY=$d timeout 2400 node $S/dist/tools/probe_moment.mjs $S/builds3/headm/dist $F36/$fid GrosPoivreau > $O/${fid}_d$d.jsonl 2> $O/${fid}_d$d.err
  done
done
echo done > $O/DONE
