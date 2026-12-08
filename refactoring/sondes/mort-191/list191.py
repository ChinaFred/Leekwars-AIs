"""Liste "id dossier" des combats de la mesure (meas.jsonl), cherchés dans les dossiers donnés dans l'ordre.
python3 -I list191.py <meas.jsonl> <sortie.txt> <dossier>..."""
import json, os, sys
src, out, dirs = sys.argv[1], sys.argv[2], sys.argv[3:]
ids = []
for line in open(src):
    f = json.loads(line)['fight']
    if f not in ids:
        ids.append(f)
missing = 0
with open(out, 'w') as o:
    for f in ids:
        d = next((d for d in dirs if os.path.exists(os.path.join(d, f, 'fight.json'))), None)
        if d is None:
            missing += 1
            continue
        o.write(f'{f} {d}\n')
print(len(ids), 'combats,', missing, 'introuvables')
