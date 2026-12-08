"""Fiche 190 : dans la sortie de unl.mjs, garde les tours où l'étape choisie change hors de son score (s) ; état certain seulement.
python3 -I unlfilter.py <sortie>"""
import re, sys
lines = open(sys.argv[1]).read().split('\n')
strip = lambda s: re.sub(r' s -?[0-9.]+', '', s.strip()[2:])
for i, line in enumerate(lines):
    if re.match(r'^\d+ T\d+ ', line) and i + 2 < len(lines):
        a, b = lines[i + 1], lines[i + 2]
        if strip(a) != strip(b):
            print(line + '\n' + a + '\n' + b)
