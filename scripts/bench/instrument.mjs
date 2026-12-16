// Instrumenteur du banc de coût en opérations (`ops.mjs`) : copie un build compilé (`dist/`) en ajoutant, devant chaque instruction
// et autour de chaque nœud d'expression évalué, un compteur `globalThis.__J.n`. Le moteur facture le JavaScript 0,6 opération par
// événement de son compteur (`PolyglotEntityAI.java`, `StatementCounter.java` : instructions et nœuds d'expression de GraalJS,
// prélude exclu) ; `ops-model.mjs` fait ce produit.
//
// C'est un MODÈLE du compteur, pas sa copie : le marquage exact des nœuds par GraalJS n'est pas reproduit. Règles :
// - 1 événement par nœud d'expression évalué : identifiant, littéral, `this`, accès à une propriété ou à un élément, appel (plus
//   1 pour l'appelé quand c'est un accès), opérateur, littéral de tableau ou d'objet, gabarit, fonction créée ;
// - 1 par instruction (`return`, `if`, boucle, `break`, `throw`, `try`, `switch`, déclaration initialisée) ; une instruction faite
//   d'une seule expression ne compte que son expression ;
// - affectation simple 1 de plus, composée (`+=`) et `++`/`--` 3 de plus (lecture, opération, écriture) ; `new` 2 ;
// - un tour de `for…of` ou `for…in` 1 (écriture de la variable), 2 si la variable est déstructurée.
// Les chaînes optionnelles (`a?.b`) ne sont pas emballées maillon par maillon : leur court-circuit compte comme si tout était évalué.
// L'instrumenteur lit un build ; il n'appelle jamais `npm run build` et n'écrit jamais dans le `dist/` du dépôt.
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { dirname, join } from "node:path"

const ts = createRequire(import.meta.url)("typescript")
const K = ts.SyntaxKind
const f = ts.factory

// Attribution par fonction (`instrumentSource(…, { byFunction: true })`, banc `exact.mjs --functions`) : chaque compteur ajoute aussi ses
// événements à `__J.c["<fichier>:<fonction>"]`, la fonction nommée qui l'entoure (coût propre, sans les fonctions appelées).
const scope = { file: "", names: [], byFunction: false }
const plainCounter = (k) => f.createBinaryExpression(
	f.createPropertyAccessExpression(f.createIdentifier("__J"), "n"), K.PlusEqualsToken, f.createNumericLiteral(String(k)))
const counter = (k) => {
	if (!scope.byFunction) return plainCounter(k)
	const slot = f.createElementAccessExpression(f.createPropertyAccessExpression(f.createIdentifier("__J"), "c"),
		f.createStringLiteral(`${scope.file}:${scope.names[scope.names.length - 1] ?? "<module>"}`))
	const add = f.createBinaryExpression(slot, K.EqualsToken, f.createBinaryExpression(
		f.createParenthesizedExpression(f.createBinaryExpression(slot, K.BarBarToken, f.createNumericLiteral("0"))), K.PlusToken, f.createNumericLiteral(String(k))))
	return f.createBinaryExpression(plainCounter(k), K.CommaToken, add)
}
const wrap = (k, expr) => k <= 0 ? expr : f.createParenthesizedExpression(f.createBinaryExpression(counter(k), K.CommaToken, expr))
const bump = (k) => f.createExpressionStatement(counter(k))

const ASSIGN = new Set([K.EqualsToken, K.PlusEqualsToken, K.MinusEqualsToken, K.AsteriskEqualsToken, K.SlashEqualsToken, K.PercentEqualsToken,
	K.AsteriskAsteriskEqualsToken, K.LessThanLessThanEqualsToken, K.GreaterThanGreaterThanEqualsToken, K.GreaterThanGreaterThanGreaterThanEqualsToken,
	K.AmpersandEqualsToken, K.BarEqualsToken, K.CaretEqualsToken, K.BarBarEqualsToken, K.AmpersandAmpersandEqualsToken, K.QuestionQuestionEqualsToken])

/** Source JavaScript (module ES) → même module, compteur d'événements posé. `name` ne sert qu'aux messages d'erreur. */
export function instrumentSource(text, name = "module.js", { byFunction = false } = {}) {
	scope.file = name.replace(/\\/g, "/").replace(/\.js$/, "").split("/").pop()
	scope.names = []
	scope.byFunction = byFunction
	const source = ts.createSourceFile(name, text, ts.ScriptTarget.ES2022, true, ts.ScriptKind.JS)
	const result = ts.transform(source, [(context) => {
		// Expression en position « emballable » : rendue emballée avec son compte.
		const E = (node) => { const [out, k] = raw(node); return wrap(k, out) }
		// Cible d'affectation : [nœud transformé, événements reportés au parent].
		function target(node) {
			if (ts.isIdentifier(node)) return [node, 0]
			if (ts.isPropertyAccessExpression(node)) return [f.updatePropertyAccessExpression(node, E(node.expression), node.name), 0]
			if (ts.isElementAccessExpression(node)) return [f.updateElementAccessExpression(node, E(node.expression), E(node.argumentExpression)), 0]
			if (ts.isParenthesizedExpression(node)) { const [inner, k] = target(node.expression); return [f.updateParenthesizedExpression(node, inner), k] }
			return [node, 1] // motif de déstructuration : laissé tel quel
		}
		// Appelé : un accès n'est pas emballé (l'appel perdrait son `this`), son événement est reporté à l'appel.
		function callee(node) {
			if (node.kind === K.SuperKeyword || node.kind === K.ImportKeyword) return [node, 0]
			if (ts.isPropertyAccessExpression(node) && !ts.isOptionalChain(node)) {
				if (node.expression.kind === K.SuperKeyword) return [node, 1]
				return [f.updatePropertyAccessExpression(node, E(node.expression), node.name), 1]
			}
			if (ts.isElementAccessExpression(node) && !ts.isOptionalChain(node)) {
				return [f.updateElementAccessExpression(node, E(node.expression), E(node.argumentExpression)), 1]
			}
			if (ts.isOptionalChain(node)) return chain(node)
			return [E(node), 0]
		}
		function chain(node) {
			const head = (expr) => ts.isOptionalChain(expr) ? chain(expr) : [E(expr), 0]
			if (ts.isPropertyAccessChain(node)) { const [x, k] = head(node.expression); return [f.updatePropertyAccessChain(node, x, node.questionDotToken, node.name), k + 1] }
			if (ts.isElementAccessChain(node)) { const [x, k] = head(node.expression); return [f.updateElementAccessChain(node, x, node.questionDotToken, E(node.argumentExpression)), k + 1] }
			if (ts.isCallChain(node)) { const [x, k] = head(node.expression); return [f.updateCallChain(node, x, node.questionDotToken, node.typeArguments, node.arguments.map(arg)), k + 1] }
			if (ts.isNonNullChain(node)) return head(node.expression)
			return [node, 1]
		}
		const arg = (node) => ts.isSpreadElement(node) ? f.updateSpreadElement(node, E(node.expression)) : E(node)
		// Nom d'une fonction pour l'attribution : le sien, celui de la variable ou de la propriété qui la reçoit, sinon « parent>anon ».
		const nameOf = (node) => {
			if (node.name !== undefined && ts.isIdentifier(node.name)) return node.name.text
			const parent = node.parent
			if (parent !== undefined && (ts.isVariableDeclaration(parent) || ts.isPropertyAssignment(parent)) && ts.isIdentifier(parent.name)) return parent.name.text
			return `${scope.names[scope.names.length - 1] ?? "<module>"}>anon`
		}
		const within = (node, visit) => {
			if (!scope.byFunction || !ts.isFunctionLike(node)) return visit()
			scope.names.push(nameOf(node))
			try { return visit() } finally { scope.names.pop() }
		}
		const fnBody = (node) => within(node, () => ts.visitEachChild(node, visitor, context))
		// [nœud transformé (enfants emballés), événements propres et reportés]
		function raw(node) {
			switch (node.kind) {
				case K.ParenthesizedExpression: { const [inner, k] = raw(node.expression); return [f.updateParenthesizedExpression(node, inner), k] }
				case K.Identifier: case K.ThisKeyword: case K.NumericLiteral: case K.StringLiteral: case K.NoSubstitutionTemplateLiteral:
				case K.TrueKeyword: case K.FalseKeyword: case K.NullKeyword: case K.RegularExpressionLiteral: case K.BigIntLiteral:
					return [node, 1]
				case K.PropertyAccessExpression:
					if (ts.isOptionalChain(node)) return chain(node)
					if (node.expression.kind === K.SuperKeyword) return [node, 1]
					return [f.updatePropertyAccessExpression(node, E(node.expression), node.name), 1]
				case K.ElementAccessExpression:
					if (ts.isOptionalChain(node)) return chain(node)
					return [f.updateElementAccessExpression(node, E(node.expression), E(node.argumentExpression)), 1]
				case K.CallExpression: {
					if (ts.isOptionalChain(node)) return chain(node)
					const [c, k] = callee(node.expression)
					return [f.updateCallExpression(node, c, node.typeArguments, node.arguments.map(arg)), 1 + k]
				}
				case K.NewExpression:
					return [f.updateNewExpression(node, node.expression, node.typeArguments, node.arguments?.map(arg)), 2]
				case K.BinaryExpression: {
					const op = node.operatorToken.kind
					if (ASSIGN.has(op)) {
						if (op === K.EqualsToken && (ts.isArrayLiteralExpression(node.left) || ts.isObjectLiteralExpression(node.left))) {
							return [f.updateBinaryExpression(node, node.left, node.operatorToken, E(node.right)), 2]
						}
						const [left, k] = target(node.left)
						return [f.updateBinaryExpression(node, left, node.operatorToken, E(node.right)), (op === K.EqualsToken ? 1 : 3) + k]
					}
					return [f.updateBinaryExpression(node, E(node.left), node.operatorToken, E(node.right)), 1]
				}
				case K.PrefixUnaryExpression: case K.PostfixUnaryExpression: {
					if (node.operator === K.PlusPlusToken || node.operator === K.MinusMinusToken) {
						const [operand, k] = target(node.operand)
						return [node.kind === K.PrefixUnaryExpression ? f.updatePrefixUnaryExpression(node, operand) : f.updatePostfixUnaryExpression(node, operand), 3 + k]
					}
					return [f.updatePrefixUnaryExpression(node, E(node.operand)), 1]
				}
				case K.TypeOfExpression:
					if (ts.isIdentifier(node.expression)) return [node, 2]
					return [f.updateTypeOfExpression(node, E(node.expression)), 1]
				case K.DeleteExpression: { const [operand, k] = target(node.expression); return [f.updateDeleteExpression(node, operand), 1 + k] }
				case K.VoidExpression: return [f.updateVoidExpression(node, E(node.expression)), 1]
				case K.ConditionalExpression:
					return [f.updateConditionalExpression(node, E(node.condition), node.questionToken, E(node.whenTrue), node.colonToken, E(node.whenFalse)), 1]
				case K.ArrayLiteralExpression:
					return [f.updateArrayLiteralExpression(node, node.elements.map((el) => ts.isOmittedExpression(el) ? el : arg(el))), 1]
				case K.ObjectLiteralExpression:
					return [f.updateObjectLiteralExpression(node, node.properties.map((p) => {
						if (ts.isPropertyAssignment(p)) {
							return f.updatePropertyAssignment(p, ts.isComputedPropertyName(p.name) ? f.updateComputedPropertyName(p.name, E(p.name.expression)) : p.name, E(p.initializer))
						}
						if (ts.isShorthandPropertyAssignment(p)) return f.createPropertyAssignment(p.name, E(p.name))
						if (ts.isSpreadAssignment(p)) return f.updateSpreadAssignment(p, E(p.expression))
						return fnBody(p)
					})), 1]
				case K.TemplateExpression:
					return [f.updateTemplateExpression(node, node.head, node.templateSpans.map((s) => f.updateTemplateSpan(s, E(s.expression), s.literal))), 1]
				case K.ArrowFunction: case K.FunctionExpression: case K.ClassExpression:
					return [fnBody(node), 1]
				case K.SpreadElement:
					return [f.updateSpreadElement(node, E(node.expression)), 0]
				case K.AwaitExpression: return [f.updateAwaitExpression(node, E(node.expression)), 1]
				case K.TaggedTemplateExpression: case K.MetaProperty: case K.YieldExpression: case K.OmittedExpression:
					return [node, 1]
				default:
					throw new Error(`expression non gérée : ${K[node.kind]} dans ${name}`)
			}
		}
		const asBlock = (stmt) => { const out = S(stmt); return out.length === 1 && ts.isBlock(out[0]) ? out[0] : f.createBlock(out, true) }
		const declList = (list) => f.updateVariableDeclarationList(list, list.declarations.map((d) =>
			f.updateVariableDeclaration(d, d.name, d.exclamationToken, d.type, d.initializer ? wrap(ts.isIdentifier(d.name) ? 0 : 1, E(d.initializer)) : undefined)))
		// Instruction → liste d'instructions (compteur éventuel devant).
		function S(node) {
			switch (node.kind) {
				case K.Block: return [f.updateBlock(node, node.statements.flatMap(S))]
				case K.EmptyStatement: case K.ImportDeclaration: case K.ExportDeclaration: case K.DebuggerStatement:
					return [node]
				case K.ExportAssignment: return [f.updateExportAssignment(node, node.modifiers, E(node.expression))]
				case K.FunctionDeclaration: case K.ClassDeclaration: return [fnBody(node)]
				case K.ExpressionStatement: return [f.updateExpressionStatement(node, E(node.expression))]
				case K.VariableStatement:
					// Une écriture par déclaration initialisée.
					return [bump(node.declarationList.declarations.filter((d) => d.initializer).length), f.updateVariableStatement(node, node.modifiers, declList(node.declarationList))]
				case K.ReturnStatement: return [bump(1), f.updateReturnStatement(node, node.expression ? E(node.expression) : undefined)]
				case K.ThrowStatement: return [bump(1), f.updateThrowStatement(node, E(node.expression))]
				case K.BreakStatement: case K.ContinueStatement: return [bump(1), node]
				case K.IfStatement:
					return [bump(1), f.updateIfStatement(node, E(node.expression), asBlock(node.thenStatement), node.elseStatement ? asBlock(node.elseStatement) : undefined)]
				case K.LabeledStatement: return [bump(1), f.updateLabeledStatement(node, node.label, loop(node.statement))]
				case K.ForStatement: case K.ForOfStatement: case K.ForInStatement: case K.WhileStatement: case K.DoStatement:
					return [bump(1), loop(node)]
				case K.SwitchStatement:
					return [bump(1), f.updateSwitchStatement(node, E(node.expression), f.updateCaseBlock(node.caseBlock, node.caseBlock.clauses.map((c) =>
						ts.isCaseClause(c) ? f.updateCaseClause(c, E(c.expression), c.statements.flatMap(S)) : f.updateDefaultClause(c, c.statements.flatMap(S)))))]
				case K.TryStatement:
					return [bump(1), f.updateTryStatement(node, asBlock(node.tryBlock),
						node.catchClause ? f.updateCatchClause(node.catchClause, node.catchClause.variableDeclaration, asBlock(node.catchClause.block)) : undefined,
						node.finallyBlock ? asBlock(node.finallyBlock) : undefined)]
				default:
					throw new Error(`instruction non gérée : ${K[node.kind]} dans ${name}`)
			}
		}
		// Boucle (le compteur de l'instruction est posé par l'appelant).
		function loop(node) {
			const body = (stmt, extra) => { const b = asBlock(stmt); return extra > 0 ? f.updateBlock(b, [bump(extra), ...b.statements]) : b }
			switch (node.kind) {
				case K.ForStatement: {
					const init = node.initializer === undefined ? undefined : ts.isVariableDeclarationList(node.initializer) ? declList(node.initializer) : E(node.initializer)
					return f.updateForStatement(node, init, node.condition ? E(node.condition) : undefined, node.incrementor ? E(node.incrementor) : undefined, body(node.statement, 0))
				}
				case K.ForOfStatement: {
					const names = ts.isVariableDeclarationList(node.initializer) && !ts.isIdentifier(node.initializer.declarations[0].name) ? 2 : 1
					return f.updateForOfStatement(node, node.awaitModifier, node.initializer, E(node.expression), body(node.statement, names))
				}
				case K.ForInStatement: return f.updateForInStatement(node, node.initializer, E(node.expression), body(node.statement, 1))
				case K.WhileStatement: return f.updateWhileStatement(node, E(node.expression), body(node.statement, 0))
				case K.DoStatement: return f.updateDoStatement(node, body(node.statement, 0), E(node.expression))
				default: { const out = S(node); return out.length === 1 ? out[0] : f.createBlock(out, true) }
			}
		}
		function visitor(node) {
			if (ts.isBlock(node)) return f.updateBlock(node, node.statements.flatMap(S))
			if (ts.isArrowFunction(node) && !ts.isBlock(node.body)) {
				return within(node, () => f.updateArrowFunction(node, node.modifiers, node.typeParameters, node.parameters.map((p) => ts.visitEachChild(p, visitor, context)),
					node.type, node.equalsGreaterThanToken, wrap(1, E(node.body))))
			}
			if (scope.byFunction && (ts.isMethodDeclaration(node) || ts.isConstructorDeclaration(node) || ts.isAccessor(node)) && node.body !== undefined) return fnBody(node)
			if (ts.isParameter(node) && node.initializer) {
				return f.updateParameterDeclaration(node, node.modifiers, node.dotDotDotToken, node.name, node.questionToken, node.type, E(node.initializer))
			}
			if (ts.isPropertyDeclaration(node) && node.initializer) {
				return f.updatePropertyDeclaration(node, node.modifiers, node.name, node.questionToken ?? node.exclamationToken, node.type, E(node.initializer))
			}
			if (ts.isBindingElement(node) || ts.isHeritageClause(node)) return node
			return ts.visitEachChild(node, visitor, context)
		}
		return (file) => f.updateSourceFile(file, file.statements.flatMap(S))
	}])
	const out = ts.createPrinter({ removeComments: true }).printFile(result.transformed[0])
	result.dispose()
	return out
}

/**
 * Copie instrumentée de tous les `.js` de `from` (un build) vers `to`, avec un `package.json` de module ES. Rend le nombre de fichiers.
 * `options.byFunction` : attribution des événements par fonction (`instrumentSource`).
 */
export function instrumentBuild(from, to, options = {}) {
	let files = 0
	const walk = (dir) => {
		for (const entry of readdirSync(join(from, dir))) {
			const rel = join(dir, entry)
			if (statSync(join(from, rel)).isDirectory()) { walk(rel); continue }
			if (!entry.endsWith(".js")) continue
			mkdirSync(dirname(join(to, rel)), { recursive: true })
			writeFileSync(join(to, rel), instrumentSource(readFileSync(join(from, rel), "utf8"), rel, options))
			files++
		}
	}
	walk("")
	writeFileSync(join(to, "package.json"), JSON.stringify({ type: "module" }))
	return files
}
