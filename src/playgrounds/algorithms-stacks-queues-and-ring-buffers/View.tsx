"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX_OPS, SIZE, init, replay, step, summary, type Policy, type Prediction, type Tell } from "./model";

const at = (i: number, r: number) => { const a = (i / SIZE) * 2 * Math.PI - Math.PI / 2; return { x: 150 + r * Math.cos(a), y: 150 + r * Math.sin(a) }; };

export default function LastLinesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const r = replay(st), done = st.ops.length >= MAX_OPS;
  const meet = r.read === r.write;
  const unread = (i: number) => (i - r.read + SIZE) % SIZE < r.says;
  return (
    <PgFrame title="The last lines" onReset={() => dispatch({ type: "reset" })}>
      <PgPredict<Prediction>
        question="A ring has eight slots and remembers two slot numbers, where to write next and where to read next. Both are at slot 3. How many lines are waiting?"
        options={[{ value: "zero", label: "None" }, { value: "eight", label: "Eight" }, { value: "unknown", label: "You cannot tell" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="unknown"
        explain="The positions are equal when nothing is waiting. They are equal again when the writer has gone all the way round and filled every slot. The ring needs one more fact."
      />

      <div className="pg-card">
        <span className="label">Eight slots</span>
        <svg className="asq-ring" viewBox="-28 0 356 300" role="img" aria-label={`Ring of ${SIZE} slots. Write position ${r.write}, read position ${r.read}. ${r.slots.map((l, i) => `Slot ${i}: ${l === null ? "free" : `line ${l}${unread(i) ? "" : ", lost"}`}`).join(". ")}.`}>
          <circle cx="150" cy="150" r="98" className="asq-track" />
          {r.slots.map((l, i) => {
            const p = at(i, 98), t = at(i, 62);
            return (
              <g key={i}>
                <rect x={p.x - 23} y={p.y - 17} width="46" height="34" className={l === null ? "asq-free" : unread(i) ? "asq-held" : "asq-gone"} />
                <text x={p.x} y={p.y + 5} className="asq-line">{l ?? ""}</text>
                <text x={t.x} y={t.y + 4} className="asq-no">{i}</text>
              </g>
            );
          })}
          {([["read", r.read, meet ? -11 : 0], ["write", r.write, meet ? 11 : 0]] as const).map(([name, i, dy]) => {
            const p = at(i, 98), left = p.x < 140, mid = Math.abs(p.x - 150) < 10;
            // Beside the slot, or above and below the ring for the two slots in the middle.
            const x = mid ? 150 + (dy ? dy * 2.4 : 0) : left ? p.x - 28 : p.x + 28;
            const y = mid ? (p.y < 150 ? p.y - 24 : p.y + 34) : p.y + 4 + dy;
            return <text key={name} x={x} y={y} className={`asq-pos ${name}`} textAnchor={mid ? "middle" : left ? "end" : "start"}>{name}</text>;
          })}
          <text x="150" y="146" className="asq-says">{r.says}</text>
          <text x="150" y="164" className="asq-no">waiting</text>
        </svg>
        <p className="asq-note" aria-live="polite">{r.note}</p>
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "op", op: "write", times: 1 })} disabled={done}>Write a line</PgButton>
          <PgButton onClick={() => dispatch({ type: "op", op: "write", times: 8 })} disabled={done}>Write 8</PgButton>
          <PgButton onClick={() => dispatch({ type: "op", op: "send", times: 1 })} disabled={done}>Send a line</PgButton>
          <PgButton onClick={() => dispatch({ type: "op", op: "send", times: 4 })} disabled={done}>Send 4</PgButton>
          <PgButton onClick={() => dispatch({ type: "again" })} disabled={!st.ops.length}>Empty the ring</PgButton>
        </div>
        {done && <p className="pg-rule">That is {MAX_OPS} steps. Empty the ring to go on.</p>}
        <span className="label">What the ring remembers</span>
        <PgChoice<Tell> label="What the ring remembers" value={st.tell} onChange={(value) => dispatch({ type: "tell", value })}
          options={[{ value: "slots", label: "Two slot numbers" }, { value: "spare", label: "The same, one slot stays free" }, { value: "count", label: "Two counts that keep growing" }]} />
        <span className="label">When a line finds the ring full</span>
        <PgChoice<Policy> label="When a line finds the ring full" value={st.policy} onChange={(value) => dispatch({ type: "policy", value })}
          options={[{ value: "oldest", label: "Overwrite the oldest" }, { value: "newest", label: "Refuse the new one" }]} />
        <p className="pg-rule">A change here replays your own writes and sends.</p>
        <dl className="pg-stats">
          <div><dt>Moved in the ring</dt><dd>0</dd></div>
          <div><dt>Moved in a list</dt><dd>{r.moves}</dd></div>
          <div><dt>Given up</dt><dd>{r.dropped}</dd></div>
          <div className={r.vanished ? "bad" : ""}><dt>Vanished</dt><dd>{r.vanished}</dd></div>
        </dl>
      </div>

      {r.wasFull && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your run</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Juho Snellman's I've been writing ring buffers wrong all these years", href: "https://www.snellman.net/blog/archive/2016-12-13-ring-buffers/" },
        { title: "the Linux kernel's notes on circular buffers", href: "https://docs.kernel.org/core-api/circular-buffers.html" },
      ]} />
      <style>{CSS}</style>
    </PgFrame>
  );
}

const CSS = `
.asq-ring { width: 100%; max-width: 390px; justify-self: center; }
.asq-track { fill: none; stroke: var(--line); stroke-width: 1px; }
.asq-ring rect { stroke: var(--line); fill: var(--surface); transition: fill .2s; }
.asq-ring rect.asq-held { fill: var(--hl); stroke: var(--accent); }
.asq-ring rect.asq-gone { fill: var(--pain-bg); stroke: var(--pain); stroke-dasharray: 3 2; }
.asq-ring text { font-family: var(--f-code); fill: var(--ink); }
.asq-line { font-size: 14px; font-weight: 700; text-anchor: middle; }
.asq-no { font-size: 11px; text-anchor: middle; } .asq-ring text.asq-no { fill: var(--ink-2); }
.asq-says { font-size: 26px; font-weight: 700; text-anchor: middle; }
.asq-pos { font-size: 12px; font-weight: 700; } .asq-ring text.write { fill: var(--accent); }
.asq-note { margin: 0; min-height: 4.4em; }
@media (prefers-reduced-motion: reduce) { .asq-ring rect { transition: none; } }
`;
