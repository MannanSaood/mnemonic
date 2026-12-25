// Fast content check without a full Next build: node --experimental-strip-types scripts/check.ts [topic.mdx ...]
// Validates frontmatter, steps, line ranges, roles, checks, glossary, playgrounds; compiles each
// MDX section; and highlights every code variant.
import fs from "node:fs";
import path from "node:path";
import { compile } from "@mdx-js/mdx";
import remarkGfm from "remark-gfm";
import { CHAR, crosses, drawEdge, fitScale, layoutEdges, type Box } from "../src/lib/diagram-geometry.ts";
import { getTopic, listRoadmaps, listTopics, prepareCode } from "../src/lib/content.ts";
import type { DiagramSpec } from "../src/lib/types.ts";

const args = process.argv.slice(2);
const files = args.length ? args : fs.readdirSync("content", { withFileTypes: true })
  .filter((d) => d.isDirectory() && !["glossary", "roadmaps", "outlines"].includes(d.name))
  .flatMap((d) => fs.readdirSync(path.join("content", d.name)).filter((f) => f.endsWith(".mdx")).map((f) => path.join("content", d.name, f)));

/** Things a reader would see wrong in the finished diagram. */
function diagramProblems(d: DiagramSpec): string[] {
  const out: string[] = [];
  const holds = (o: Box, b: Box) => o.x <= b.x && o.y <= b.y && o.x + o.w >= b.x + b.w && o.y + o.h >= b.y + b.h;
  for (const n of d.nodes) for (const when of ["before", "after"] as const) {
    for (const [value, cw] of [[n[when].title, n.kind === "concrete" ? CHAR.concreteTitle : CHAR.title], [n[when].sub, CHAR.sub]] as const) {
      for (const s of typeof value === "object" ? Object.values(value) : [value ?? ""]) {
        if (s && s.length * cw * fitScale(s, cw, n[when].w) > n[when].w) out.push(`"${s}" is too long for box ${n.id} (${when}, w ${n[when].w})`);
      }
    }
  }
  const { plans, labels } = layoutEdges(Object.fromEntries(d.nodes.map((n) => [n.id, n.after])), d.edges, d);
  for (const e of d.edges) {
    if (e.kind === "implements") continue;
    const key = `${e.from}>${e.to}`;
    if (labels[key]?.hits) out.push(`no room for the label ${JSON.stringify(e.label)} (${key}): shorten it or widen the gap`);
    const a = d.nodes.find((n) => n.id === e.from)!.after, b = d.nodes.find((n) => n.id === e.to)!.after;
    const others = d.nodes.filter((n) => n.id !== e.from && n.id !== e.to);
    const points = drawEdge(a, b, plans[key]);
    for (const o of others) {
      if (holds(o.after, a) || holds(o.after, b) || holds(a, o.after) || holds(b, o.after)) continue;
      if (points.some((p, i) => i > 0 && crosses(points[i - 1], p, o.after))) out.push(`the arrow ${e.from} > ${e.to} passes behind ${o.id}: leave a gap of 18 between columns`);
    }
  }
  return out;
}

let failed = 0;
for (const f of files) {
  const [track, file] = f.replace(/\\/g, "/").split("/").slice(-2);
  try {
    const t = getTopic(track, file.replace(/\.mdx$/, ""));
    for (const s of t.steps) await compile(s.mdx, { remarkPlugins: [remarkGfm] }).catch((e) => { throw new Error(`MDX in step [${s.key}]: ${e.message}`); });
    if (t.reference) await compile(t.reference, { remarkPlugins: [remarkGfm] }).catch((e) => { throw new Error(`MDX in [reference]: ${e.message}`); });
    await prepareCode(t.meta);
    const drawn = t.meta.diagram ? diagramProblems(t.meta.diagram) : [];
    const prose = [...t.steps.map((s) => s.mdx), t.reference ?? ""].join("\n");
    for (const [, url] of prose.matchAll(/\]\((\/[^)\s]*)\)/g)) {
      const id = url.split("#")[0].replace(/^\/|\/$/g, "").replace(/\/reference$/, "");
      if (!fs.existsSync(path.join("content", `${id}.mdx`))) throw new Error(`link to a missing lesson: ${url} (write /track/lesson/)`);
    }
    if (drawn.length) throw new Error(`diagram: ${drawn.join("; ")}`);
    console.log(`ok   ${t.meta.id}`);
  } catch (e) {
    failed++;
    console.error(`FAIL ${f}\n     ${(e as Error).message}`);
  }
}
try { listTopics(); listRoadmaps(); } catch (e) { failed++; console.error(`FAIL ${(e as Error).message}`); }
if (failed) process.exit(1);
