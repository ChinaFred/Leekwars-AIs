#!/bin/bash
# Rejoue les tours de turns.txt avec les builds donnés (3 processus node au plus) : runs/<id>-<tour>-<build>.{txt,jsonl}. ./runvar.sh <build> [<build>...]
B=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/brief176
for v in "$@"; do while read id name round; do echo "$id $name $round $v"; done < $B/turns.txt; done |
  xargs -P 3 -L 1 bash -c 'node '$B'/probe2.mjs '$B'/ib-$3 $0 $1 $2 '$B'/runs/$0-$2-$3.jsonl > '$B'/runs/$0-$2-$3.txt 2>&1'
