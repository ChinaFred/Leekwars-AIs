#!/bin/bash
G=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32
v=$1; fid=$2
mkdir -p $G/vout/$v
rm -f $G/vout/$v/$fid.jsonl
BEAM_DUMP=$G/vout/$v/$fid.jsonl BEAM_ME=0 BEAM_KINDS=final timeout 900 node $G/replay.mjs $G/var/$v/dist $fid 0 GrosPoivreau - > $G/vout/$v/$fid.txt 2>&1
