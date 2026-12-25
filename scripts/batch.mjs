// Stage or commit a batch of finished lessons in one process.
//   node scripts/batch.mjs stage  track/slug ...   copy them into the clean checkout (../mnemonic-ci), replacing what was staged before
//   node scripts/batch.mjs commit                  commit the staged lessons, one commit each, if they are still what was verified
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const CI = "../mnemonic-ci", LIST = path.join(CI, "node_modules/.cache/staged.json");
const git = (cwd, ...args) => execFileSync("git", args, { cwd, encoding: "utf8" });
const [cmd, ...ids] = process.argv.slice(2);

function filesOf(id) {
  const mdx = fs.readFileSync(`content/${id}.mdx`, "utf8");
  const model = mdx.match(/^playground:\s*\r?\n(?:[ \t].*\r?\n)*?[ \t]+model:[ \t]*["']?([\w-]+)/m)?.[1];
  if (!model) throw new Error(`${id}: no playground model`);
  const files = [`content/${id}.mdx`, `src/playgrounds/${model}`, `tests/${model}.test.ts`];
  for (const f of files) if (!fs.existsSync(f)) throw new Error(`${id}: missing ${f}`);
  for (const g of new Set([model, id.split("/")[1]])) if (fs.existsSync(`content/glossary/${g}.yaml`)) files.push(`content/glossary/${g}.yaml`);
  const title = mdx.match(/^title:[ \t]*(.*?)\r?$/m)[1].replace(/^["']|["']$/g, "");
  return { files, title };
}
const flat = (f) => (fs.statSync(f).isDirectory() ? fs.readdirSync(f).flatMap((n) => flat(`${f}/${n}`)) : [f]);

if (cmd === "stage") {
  const all = ids.map((id) => ({ id, ...filesOf(id) })); // fails before anything is touched
  git(CI, "checkout", "-q", "--", ".");
  git(CI, "clean", "-fdq", "content", "src", "tests");
  git(CI, "checkout", "-q", "--detach", "main");
  for (const l of all) for (const f of l.files) fs.cpSync(f, path.join(CI, f), { recursive: true });
  fs.mkdirSync(path.dirname(LIST), { recursive: true });
  fs.writeFileSync(LIST, JSON.stringify(ids));
  console.log(`staged ${ids.length} on ${git(CI, "log", "--oneline", "-1").trim()}`);
} else if (cmd === "commit") {
  const todo = [];
  for (const id of JSON.parse(fs.readFileSync(LIST, "utf8"))) {
    const { files, title } = filesOf(id);
    const changed = files.flatMap(flat).filter((f) => !fs.existsSync(path.join(CI, f)) || !fs.readFileSync(f).equals(fs.readFileSync(path.join(CI, f))));
    if (changed.length) { console.log(`CHANGED since verified, not committed: ${id} (${changed.join(", ")})`); continue; }
    todo.push({ id, files, title });
  }
  // One git add for the whole batch and one commit per lesson: starting git is the slow part on Windows.
  if (todo.length) git(".", "add", "--", ...todo.flatMap((l) => l.files));
  const staged = new Set(git(".", "diff", "--cached", "--name-only").split("\n"));
  for (const { id, files, title } of todo) {
    if (!files.flatMap(flat).some((f) => staged.has(f))) { console.log(`already committed: ${id}`); continue; }
    git(".", "commit", "-q", "-m", `Add the lesson ${title} (${id.split("/")[0]}) and its playground`, "--only", "--", ...files);
  }
  console.log(git(".", "log", "--oneline", "-1").trim());
} else { console.error("usage: batch.mjs stage <ids...> | commit"); process.exit(1); }
