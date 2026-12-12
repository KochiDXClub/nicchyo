import path from "node:path";
import ts from "typescript";

function runtimeModule(node) {
  if (ts.isImportDeclaration(node)) {
    const clause = node.importClause;
    if (clause?.isTypeOnly) return;
    const bindings = clause?.namedBindings;
    if (!clause?.name && bindings && ts.isNamedImports(bindings) &&
        bindings.elements.length && bindings.elements.every(element => element.isTypeOnly)) return;
    return node.moduleSpecifier;
  }
  if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
    const clause = node.exportClause;
    if (clause && ts.isNamedExports(clause) && clause.elements.length &&
        clause.elements.every(element => element.isTypeOnly)) return;
    return node.moduleSpecifier;
  }
}

// 静的な import / re-export の向きだけを調べる。型専用の参照は実行時依存に含めない。
export function architectureFindings(files) {
  const findings = new Set();
  for (const [file, content] of files) {
    const tree = ts.createSourceFile(file, content, ts.ScriptTarget.Latest);
    for (const statement of tree.statements) {
      const spec = runtimeModule(statement)?.text;
      if (!spec) continue;
      const target = spec.startsWith("@/") ? path.posix.normalize(spec.slice(2))
        : spec.startsWith(".") ? path.posix.join(path.posix.dirname(file), spec) : "";
      if (target.startsWith("app/")) {
        findings.add(`共通ライブラリから画面コードへの実行時依存: ${file} → ${target}`);
      }
    }
  }
  return findings;
}

export function newDependencies(before, after) {
  const previous = architectureFindings(before);
  return [...architectureFindings(after)].filter(issue => !previous.has(issue)).sort();
}
