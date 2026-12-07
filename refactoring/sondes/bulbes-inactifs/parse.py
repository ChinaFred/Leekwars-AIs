import re
CH=re.compile(r'\[Book\] chosen: \[(\d+)>(\d+) (.*?) dmg ([\d.]+) heal [\d.]+ danger ([\d.]+) s (-?[\d.]+)')
def key(line):
    if not line: return None
    m=CH.search(line)
    if not m: return line
    acts=re.sub(r'-?\d+\.\d+','',m.group(3)); acts=re.sub(r'phases \d+>\d+','',acts)
    return (int(m.group(1)),int(m.group(2)),' '.join(acts.split()),round(float(m.group(4)),1))
def dmg(line):
    m=CH.search(line or ''); return float(m.group(4)) if m else 0.0
def endcell(line):
    m=CH.search(line or ''); return int(m.group(2)) if m else None
