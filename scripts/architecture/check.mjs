import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { newDependencies } from "./rules.mjs";

function git(...args) {
  return execFileSync("git", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
}

const base = git("merge-base", "HEAD", process.argv[2] ?? "origin/develop").trim();
const changed = git("diff", "--no-renames", "--name-only", "-z", base, "--", "lib");
const untracked = git("ls-files", "-z", "--others", "--exclude-standard", "--", "lib");
const baseFiles = new Set(git("ls-tree", "-rz", "--name-only", base, "--", "lib").split("\0"));
const before = new Map();
const after = new Map();
for (const file of new Set((changed + untracked).split("\0"))) {
  if (!/\.(tsx?|jsx?|mjs)$/.test(file) || /\.(test|spec|d)\.[^.]+$/.test(file)) continue;
  if (baseFiles.has(file)) before.set(file, git("show", base + ":" + file));
  if (existsSync(file)) after.set(file, readFileSync(file, "utf8"));
}

const added = newDependencies(before, after);
console.log(`設計ルール検査: 基準 ${base.slice(0, 12)}、新規違反 ${added.length} 件`);
for (const issue of added) console.log(issue);
process.exitCode = added.length ? 1 : 0;
