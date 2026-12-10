"""Fiche 203 : variante d'un dist/ pour la mesure (hors dépôt). python3 -I variant203.py <dist source> <dist copie> <règle>
Règles : A (plafond de la carte contrôlé avant chaque ennemi d'une case), C<x> (OPS_BUDGET.THREAT_MAP = x, ex. C0.45)."""
import os, re, shutil, sys
src, dst, rule = sys.argv[1:4]
if os.path.exists(dst): shutil.rmtree(dst)
shutil.copytree(src, dst)
if rule == 'A':
    p = os.path.join(dst, 'Classes', 'Context', 'ThreatMap.js')
    s = open(p).read()
    old = """        for (const item of prepared) {
            const threat = optionsThreat("""
    new = """        for (const item of prepared) {
            if (item !== prepared[0] && overCeiling(ceiling)) {
                truncated = true;
                cause = "operations ceiling";
                break evaluation;
            }
            const threat = optionsThreat("""
    assert s.count(old) == 1
    open(p, 'w').write(s.replace(old, new))
elif rule.startswith('C'):
    p = os.path.join(dst, 'Toolbox', 'Budgets.js')
    s = open(p).read()
    assert s.count('THREAT_MAP: 0.60,') == 1
    open(p, 'w').write(s.replace('THREAT_MAP: 0.60,', 'THREAT_MAP: %s,' % rule[1:]))
else:
    raise SystemExit('règle inconnue ' + rule)
print('variante', rule, dst)
