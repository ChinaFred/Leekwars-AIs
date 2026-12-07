import sys
src = open(sys.argv[1]).read()
src = src.replace('import("../dist/', 'import(process.env.DIST + "/')
cut = src.index(sys.argv[3])
body = src[:cut]
body = body.replace('import test from "node:test"\n', '')
body += sys.argv[4] if len(sys.argv) > 4 else '''
const out = []
for (let seed = 1; seed <= 80; seed++) {
	const { text, work, counts } = printOf(seed)
	out.push({ seed, text, work, counts })
}
console.log(JSON.stringify(out))
'''
open(sys.argv[2], "w").write(body)
