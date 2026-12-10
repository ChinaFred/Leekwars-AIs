"""Fiche 204 (hors dépôt) : copie d'un build instrumenté (dist-hi) où chaque événement du compteur est aussi compté par fichier
(`globalThis.__J.f[<fichier>]`). python3 -I pf204.py <dist-hi> <copie>"""
import os, re, shutil, sys
src, dst = sys.argv[1], sys.argv[2]
if os.path.exists(dst):
    shutil.rmtree(dst)
shutil.copytree(src, dst)
n = 0
for root, _, files in os.walk(dst):
    for name in files:
        if not name.endswith('.js'):
            continue
        p = os.path.join(root, name)
        text = open(p, encoding='utf8').read()
        if '__J.n += ' not in text:
            continue
        key = os.path.relpath(p, dst)
        text = re.sub(r'__J\.n \+= (\d+)', r'__J.n += (__J.f[__F204] += \1, \1)', text)
        head = f'globalThis.__J ??= {{ n: 0 }}; globalThis.__J.f ??= {{}}; const __F204 = {key!r}; globalThis.__J.f[__F204] ??= 0;\n'
        open(p, 'w', encoding='utf8').write(head + text)
        n += 1
print(n, 'fichiers comptés par fichier :', dst)
