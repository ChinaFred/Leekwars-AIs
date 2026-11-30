# Écrit refactoring/README.md : mode d'emploi, tableau des fiches (tiré de taches.py), jalons, décisions, écartés.
import glob
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(ICI)
sys.path.insert(0, ICI)
import taches  # noqa: E402

MOT = {"sonnet": "Sonnet", "opus": "Opus", "fable": "Fable"}


def par(t):
	p = t["par"].lower()
	return "oui" if p.startswith("oui") else ("—" if p.startswith("sans") else "non")


def ligne(t):
	f = f"{t['id']}-{t['slug']}.md"
	present = os.path.exists(f"{OUT}/{f}")
	lien = f"[{t['id']}]({f})" if present else t["id"]
	dep = ", ".join(t["dep"]) or "—"
	return f"| {lien} | {t['titre']} | {t['prio']} | {MOT[t['moteur']]} | `{t['effort']}` | {par(t)} | {dep} | {t['taille']} | {t.get('etat', 'à faire')} |"


def tableau(couloir):
	rows = [ligne(t) for t in taches.T if t["couloir"] == couloir]
	head = "| Fiche | Tâche | Priorité | Moteur | Réflexion | // précédente | Dépend de | Taille | État |\n|---|---|---|---|---|---|---|---|---|"
	return head + "\n" + "\n".join(rows)


TEXTE = open(ICI + "/readme_gabarit.md").read()
for c in taches.COULOIRS:
	TEXTE = TEXTE.replace("{{TABLEAU_" + c + "}}", tableau(c))
TEXTE = TEXTE.replace("{{NB}}", str(len(taches.T)))
open(OUT + "/README.md", "w").write(TEXTE)
print("README écrit,", len(TEXTE.split("\n")), "lignes,", len(taches.T), "fiches ; fichiers présents :", len(glob.glob(OUT + "/[0-9]*.md")))
