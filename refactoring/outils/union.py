# Résout un conflit de fusion en gardant les deux côtés (le côté entrant d'abord) : pour ChangeLog.md.
import re, sys
p = sys.argv[1]
s = open(p).read()
pat = re.compile(r"<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n", re.S)
n = len(pat.findall(s))
s = pat.sub(lambda m: m.group(2) + m.group(1), s)
assert "<<<<<<<" not in s and ">>>>>>>" not in s
open(p, "w").write(s)
print(p, ":", n, "conflit(s) résolu(s) par union")
