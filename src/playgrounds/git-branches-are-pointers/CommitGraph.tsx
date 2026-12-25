"use client";
// Draws a commit graph with its names. Shared by the playgrounds of the git track.
import type { Commits } from "./graph";

export interface RefLabel { name: string; at: string; tone?: "here" | "branch" | "remote" | "plain" }

const COL = 74, LANE = 74, R = 15;

export function CommitGraph({ commits, refs, live, picked, marks, onPick, label }: {
  commits: Commits; refs: RefLabel[];
  /** Commits that some name leads to; the others are drawn faded. */
  live?: Set<string>;
  picked?: string | null;
  /** A tone per commit: new ones, broken ones, copies. */
  marks?: Record<string, "good" | "bad" | "accent">;
  onPick?: (id: string) => void;
  label: string;
}) {
  const all = Object.values(commits);
  const cols = Math.max(...all.map((c) => c.x)) + 1, lanes = Math.max(...all.map((c) => c.lane)) + 1;
  const stack = Math.max(1, ...all.map((c) => refs.filter((r) => r.at === c.id).length));
  const row = LANE + (stack - 1) * 17;
  const px = (x: number) => 44 + x * COL, py = (l: number) => 26 + l * row;
  const w = px(cols - 1) + 56, h = py(lanes - 1) + 32 + stack * 17;
  return (
    <div className="gg-wrap">
      <style>{CSS}</style>
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: "100%", maxWidth: w * 1.25, minWidth: Math.min(w * 0.8, 520) }} role="img" aria-label={label}>
        {all.flatMap((c) => c.parents.map((p, i) => {
          const a = commits[p];
          return <path key={c.id + i} className={"gg-line" + (live && !live.has(c.id) ? " gone" : "")}
            d={`M ${px(c.x)} ${py(c.lane)} C ${px(c.x) - COL / 2} ${py(c.lane)}, ${px(a.x) + COL / 2} ${py(a.lane)}, ${px(a.x)} ${py(a.lane)}`} />;
        }))}
        {all.map((c) => (
          <g key={c.id} className={"gg-commit" + (live && !live.has(c.id) ? " gone" : "") + (picked === c.id ? " picked" : "") + (marks?.[c.id] ? ` ${marks[c.id]}` : "") + (onPick ? " can" : "")}
            onClick={onPick ? () => onPick(c.id) : undefined}>
            <circle cx={px(c.x)} cy={py(c.lane)} r={R} />
            <text x={px(c.x)} y={py(c.lane) + 4}>{c.id}</text>
            {c.label && <title>{c.label}</title>}
          </g>
        ))}
        {all.flatMap((c) => refs.filter((r) => r.at === c.id).map((r, i) => {
          const wide = r.name.length * 6.2 + 10;
          return (
            <g key={r.name} className={"gg-ref " + (r.tone ?? "branch")} style={{ transform: `translate(${px(c.x)}px, ${py(c.lane) + R + 5 + i * 17}px)` }}>
              <rect x={-wide / 2} y={0} width={wide} height={15} />
              <text x={0} y={11}>{r.name}</text>
            </g>
          );
        }))}
      </svg>
    </div>
  );
}

const CSS = `
.gg-wrap { overflow-x: auto; }
.gg-wrap svg { display: block; }
.gg-line { fill: none; stroke: var(--ink-2); stroke-width: 1.6; }
.gg-line.gone { stroke: var(--line); stroke-dasharray: 3 4; }
.gg-commit circle { fill: var(--surface); stroke: var(--ink); stroke-width: 1.6; }
.gg-commit text { font-family: var(--f-code); font-size: 10.5px; text-anchor: middle; fill: var(--ink); }
.gg-commit.can { cursor: pointer; }
.gg-commit.good circle { fill: var(--good-bg); stroke: var(--good); }
.gg-commit.bad circle { fill: var(--pain-bg); stroke: var(--pain); }
.gg-commit.accent circle { fill: var(--hl); stroke: var(--accent); }
.gg-commit.gone circle { stroke: var(--line); stroke-dasharray: 3 3; }
.gg-commit.gone text { fill: var(--ink-2); }
.gg-commit.picked circle { stroke-width: 3.2; stroke: var(--accent); }
.gg-ref { transition: transform .35s var(--ease); }
.gg-ref rect { fill: var(--surface-2); stroke: var(--line); }
.gg-ref text { font-family: var(--f-code); font-size: 9.6px; text-anchor: middle; fill: var(--ink); }
.gg-ref.here rect { fill: var(--accent); stroke: var(--accent); }
.gg-ref.here text { fill: var(--accent-ink); }
.gg-ref.remote rect { fill: var(--bg); stroke: var(--ink-2); stroke-dasharray: 3 2; }
@media (prefers-reduced-motion: reduce) { .gg-ref { transition: none; } }
`;
