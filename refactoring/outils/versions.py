# Pendant une fusion : pour chaque .ts de src/ modifié des deux côtés, pose « file version » = max des deux + 1 et résout ce conflit.
import re, subprocess, sys
theirs = sys.argv[1]
def git(*a):
    return subprocess.run(["git", *a], capture_output=True, text=True).stdout
base = git("merge-base", "HEAD", theirs).strip()
ours_f = set(git("diff", "--name-only", base, "HEAD", "--", "src").split())
theirs_f = set(git("diff", "--name-only", base, theirs, "--", "src").split())
V = re.compile(r"// file version: (\d+)")
for f in sorted(ours_f & theirs_f):
    if not f.endswith(".ts"):
        continue
    vo = int(V.search(git("show", f"HEAD:{f}")).group(1))
    vt = int(V.search(git("show", f"{theirs}:{f}")).group(1))
    n = max(vo, vt) + 1
    s = open(f).read()
    s = re.sub(r"<<<<<<< [^\n]*\n// file version: \d+\n=======\n// file version: \d+\n>>>>>>> [^\n]*\n", f"// file version: {n}\n", s, count=1)
    s = V.sub(f"// file version: {n}", s, count=1)
    open(f, "w").write(s)
    reste = "<<<<<<<" in s
    print(f"{f}: {vo} et {vt} -> {n}" + ("  (AUTRES CONFLITS À RÉSOUDRE)" if reste else ""))
    if not reste:
        subprocess.run(["git", "add", f])
