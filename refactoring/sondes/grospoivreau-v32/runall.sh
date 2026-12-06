#!/bin/bash
G=/tmp/claude-0/-home-user-Leekwars-AIs/29bd5197-096e-5d03-9edf-f18ffc1505c0/scratchpad/gp32
fid=$1
rm -f $G/dumps/$fid.jsonl
BEAM_DUMP=$G/dumps/$fid.jsonl BEAM_ME=0 timeout 1500 node $G/replay.mjs $G/instr/dist $fid 0 GrosPoivreau - > $G/dumps/$fid.replay.txt 2>&1
echo "$fid $(grep -c SAME $G/dumps/$fid.replay.txt) same, $(grep -c DIFF $G/dumps/$fid.replay.txt) diff"
