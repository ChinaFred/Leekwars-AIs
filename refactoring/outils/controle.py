# Contrôle mécanique des fiches de refactoring/ : en-tête, chemins cités, numéros de ligne, renvois entre fiches.
import glob
import os
import re
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(ICI))
OUT = REPO + "/refactoring"
sys.path.insert(0, ICI)
import taches  # noqa: E402

ids = {t["id"]: t for t in taches.T}
problemes = 0


def dire(fiche, msg):
	global problemes
	problemes += 1
	print(f"{fiche}: {msg}")


def lignes(path):
	try:
		return sum(1 for _ in open(path, errors="replace"))
	except OSError:
		return None


SECTIONS = ["## Mission", "## Constats vérifiés", "## Travail demandé", "## Tests de régression attendus", "## Risques et points d'attention",
	"## Fichiers concernés", "## Commits attendus", "## Hors périmètre", "## Critères de fin"]

# Fiches au format court (écrites par l'orchestrateur, sans les sections de l'étude) : sections non contrôlées.
FORMAT_COURT = set(('08', '09', '122', '123', '124', '125', '126', '208', '209', '210', '211', '212', '213', '127', '214', '309', '128', '215', '308', '129', '130', '310', '311', '312', '131', '132', '313', '133', '134', '216', '135', '136', '137', '217', '138', '139', '314', '140', '141', '142', '143', '144', '145', '146', '147', '148', '149', '150', '154', '315', '151', '152', '153', '155', '156', '157', '158', '316', '317', '159', '218', '160', '318', '319', '161', '162', '163', '320', '321', '10', '219', '164', '220', '165', '221', '222', '166', '322', '223', '167', '168', '169', '170', '171', '172', '173', '174', '323', '324', '175', '176', '177', '325', '178', '179', '180', '181', '182', '326', '183', '327', '119', '184', '185', '186', '187', '188', '189', '190', '191', '192', '193', '194', '195', '196', '197', '198', '199', '200', '201', '202', '203', '204', '328', '329'))
# Une fiche faite, remplacée ou caduque cite le code de son époque : seules les fiches ouvertes sont contrôlées.
FERMEES = ("fait", "remplacée", "caduque")

for t in taches.T:
	if t.get('etat') == 'ébauche':
		continue
	path = f"{OUT}/{t['id']}-{t['slug']}.md"
	nom = os.path.basename(path)
	if not os.path.exists(path):
		dire(nom, "FICHE ABSENTE")
		continue
	text = open(path).read()
	m = re.match(r"---\n(.*?)\n---\n", text, re.S)
	if not m:
		dire(nom, "en-tête absent")
		continue
	fm = dict(re.findall(r"(?m)^(\w+): (.*)$", m.group(1)))
	if fm.get("etat") in FERMEES:
		continue
	attendu = {"id": f"\"{t['id']}\"", "couloir": t["couloir"], "priorite": t["prio"], "moteur": t["moteur"], "reflexion": t["effort"],
		"taille": t["taille"], "depend_de": f"[{', '.join(t['dep'])}]"}
	for k, v in attendu.items():
		if fm.get(k) != v:
			dire(nom, f"en-tête {k} = {fm.get(k)!r}, table = {v!r}")
	for s in ([] if t['id'] in FORMAT_COURT else SECTIONS):
		if s not in text:
			dire(nom, f"section manquante : {s}")
	if ("/tm" + "p/") in text or ("/home/" + "user") in text:
		dire(nom, "chemin absolu (/tmp ou /home/user)")
	corps = text.split("## Preuves détaillées")[0]
	# Chemins du dépôt cités.
	for p in sorted(set(re.findall(r"(?<![\w/])((?:src|tests|docs|scripts|LWGarden|types|\.claude|\.github)/[\w./\-]+\.(?:ts|mjs|md|py|json|d\.ts|yml))", corps))):
		if not os.path.exists(f"{REPO}/{p}"):
			# Un fichier à créer est permis s'il est annoncé comme nouveau à proximité.
			i = corps.find(p)
			autour = corps[max(0, i - 160): i + len(p) + 160].lower()
			if not re.search(r"nouveau|nouvel|à créer|créer|ajouter le fichier|sinon", autour):
				dire(nom, f"chemin inexistant : {p}")
	# Numéros de ligne cités : Fichier.ts:123
	for f, n in sorted(set(re.findall(r"([\w./\-]+\.(?:ts|mjs|md|py)):(\d+)", corps))):
		cands = [f"{REPO}/{f}"] if "/" in f else glob.glob(f"{REPO}/src/**/{f}", recursive=True) + glob.glob(f"{REPO}/tests/{f}") + glob.glob(f"{REPO}/docs/{f}") + glob.glob(f"{REPO}/LWGarden/src/{f}") + glob.glob(f"{REPO}/scripts/{f}") + glob.glob(f"{REPO}/{f}")
		cands = [c for c in cands if os.path.exists(c)]
		if not cands:
			dire(nom, f"fichier introuvable pour {f}:{n}")
		elif all((lignes(c) or 0) < int(n) for c in cands):
			dire(nom, f"ligne hors fichier : {f}:{n} ({lignes(cands[0])} lignes)")
	# Sondes citées.
	for p in sorted(set(re.findall(r"refactoring/sondes/[\w\-]+/[\w./\-]*\w", text))):
		if not os.path.exists(f"{REPO}/{p}"):
			dire(nom, f"sonde absente : {p}")
	# Renvois à d'autres fiches.
	for n in sorted(set(re.findall(r"fiches? (\d{2,3})\b", corps))):
		if n not in ids:
			dire(nom, f"renvoi à une fiche inconnue : {n}")

fichiers = {os.path.basename(p) for p in glob.glob(OUT + "/[0-9]*.md")}
prevus = {f"{t['id']}-{t['slug']}.md" for t in taches.T} | {"00-rapport.md"}
for f in sorted(fichiers - prevus):
	print("fichier hors table :", f)
print("fiches :", len(taches.T), "| problèmes :", problemes)
