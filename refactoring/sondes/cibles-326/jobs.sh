#!/bin/bash
# jobs.sh <jobs.tsv> <scripts/bench> : rejoue chaque travail, un processus node à la fois ; saute un fichier déjà fait.
n=0
while IFS=$'\t' read -r out job; do
	n=$((n+1))
	[ -s "$out" ] && continue
	t0=$(date +%s)
	printf '%s' "$job" | node --max-old-space-size=3072 "$(dirname "$0")/run-all-ops.mjs" "$2" > "$out.tmp" 2> "$out.err" && mv "$out.tmp" "$out" || echo "ECHEC $out" 
	echo "$n $(basename "$out") $(( $(date +%s) - t0 )) s"
done < "$1"
echo FIN
