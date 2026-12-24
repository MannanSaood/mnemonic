"use client";
import { useMemo, useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  CHUNK, bitsLeft, fits, goals, guess, init, mine, seedTime, shrink, step, theirs,
  type Entry, type Gen, type Knows, type Len, type State,
} from "./model";

const num = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? "" : "s"}`;
const osHex = () => Array.from(crypto.getRandomValues(new Uint8Array(64)), (b) => b.toString(16).padStart(2, "0")).join("");
const clock = (ms: number) => new Date(ms).toISOString().slice(11, 23);
const chunks = (t: string) => t.match(/.{4}/g) ?? [];
const KNOWS: Record<Knows, string> = { nothing: "nothing about the start", day: "the day it started", minute: "the minute it started" };

/** One token in groups of four characters: read, predicted, or unknown. */
function Token({ value, known, predicted, checked }: { value: string; known: number; predicted: string | null; checked?: string }) {
  const wrong = checked !== undefined && predicted !== null && predicted !== checked;
  return (
    <div className="srn-token" aria-label={known ? `${known} characters read` : undefined}>
      {chunks(value).map((c, i) => {
        const at = i * CHUNK;
        if (at < known) return <span key={i} className="read">{c}</span>;
        if (predicted) return <span key={i} className={wrong ? "bad" : checked ? "hit" : "pred"}>{predicted.slice(at - known, at - known + CHUNK)}</span>;
        return <span key={i} className="none">····</span>;
      })}
    </div>
  );
}

function Space({ s }: { s: State }) {
  const rows = shrink(s);
  return (
    <ol className="srn-space" aria-live="polite">
      {rows.map((n, i) => (
        <li key={i}>
          <span>{i === 0 ? `Knowing ${KNOWS[s.knows]}` : `${i * CHUNK} characters read`}</span>
          <span className="srn-bar"><i style={{ width: `${n === 0 ? 0 : Math.max(1.5, (Math.log2(n) / 32) * 100)}%` }} /></span>
          <b>{plural(n, "seed")}</b>
        </li>
      ))}
    </ol>
  );
}

function why(s: State): string {
  const f = fits(s);
  if (s.read === 0) return `The formula can only start from a seed, and ${num(f.count)} seeds are possible. Read some of your token to rule seeds out.`;
  if (f.count > 1) return `${num(f.count)} seeds would have produced these ${s.read} characters. Read 4 more.`;
  if (f.count === 0) return "No seed of this formula produces what you read. This token did not come from a formula you can run, so there is nothing to continue.";
  const g = guess(s)!;
  const t = seedTime(s, g.seed);
  return `One seed fits: ${t === null ? num(g.seed) : `a start at ${clock(t)} UTC`}. Run the formula from there and it writes the rest of your token, and then the next customer's.`;
}

function Result({ log }: { log: Entry[] }) {
  const hit = log.filter((e) => e.right).sort((a, b) => a.read - b.read)[0];
  const os = log.filter((e) => e.gen === "os").pop();
  const lines: string[] = [];
  if (hit) lines.push(`You read ${hit.read} of ${hit.len} characters, knowing ${KNOWS[hit.knows]}, and wrote down another customer's whole token.`);
  if (hit && log.some((e) => e.right && e.len === 64)) lines.push("Doubling the token's length did not help, because the seed stayed the same size.");
  if (os) lines.push(`Against the operating system's generator you read ${os.read} characters and had ${os.right ? "luck" : "nothing"}: all ${os.len * 4} bits of the next token were still to guess.`);
  if (!hit && !os) lines.push("You had more than one seed left, so you had no guess to make. Read further before the next token is issued.");
  if (hit || os) lines.push("A token is as hard to guess as the seed behind it, however long it looks.");
  return <p className="pg-takeaway">{lines.join(" ")}</p>;
}

type G = "all" | "eight" | "never";

export default function RandomnessPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const [pick, setPick] = useState<G | null>(null);
  const g = useMemo(() => guess(s), [s]);
  const looks = s.len * 4;
  const real = useMemo(() => bitsLeft(s), [s]);
  const done = goals(s);
  const text = useMemo(() => why(s), [s]);
  const last = s.log[s.log.length - 1];

  return (
    <PgFrame title="Write the next token" onReset={() => { setPick(null); dispatch({ type: "reset" }); }}>
      <PgPredict<G>
        question="Password-reset tokens here have 32 hex characters, so each looks like 128 random bits. You asked for one yourself. How much of it must you read to write down the next customer's token?"
        options={[
          { value: "all", label: "All 32 characters" },
          { value: "eight", label: "The first 8" },
          { value: "never", label: "It cannot be done" },
        ]}
        value={pick} onChange={setPick} revealed={s.log.some((e) => e.right)} answer="eight"
        explain="The generator is a formula with a 32-bit seed. Each 4 characters rule out all but one seed in 65,536, so 8 characters leave about one, and the formula writes everything after it."
      />

      <div className="srn-controls">
        <div><span className="label">Tokens come from</span>
          <PgChoice<Gen> label="Tokens come from" value={s.gen} onChange={(value) => dispatch({ type: "gen", value, osHex: osHex() })}
            options={[{ value: "formula", label: "A formula, seeded at start" }, { value: "os", label: "The operating system" }]} />
        </div>
        <div><span className="label">You know</span>
          <PgChoice<Knows> label="What you know about when the service started" value={s.knows} onChange={(value) => dispatch({ type: "knows", value })}
            options={[{ value: "nothing", label: "Nothing" }, { value: "day", label: "The start day" }, { value: "minute", label: "The start minute" }]} />
        </div>
        <div><span className="label">Token length</span>
          <PgChoice<string> label="Token length" value={String(s.len)} onChange={(v) => dispatch({ type: "len", value: Number(v) as Len })}
            options={[{ value: "32", label: "32" }, { value: "64", label: "64" }]} />
        </div>
      </div>

      <div className="pg-card">
        <span className="label">The token in your own email</span>
        <Token value={mine(s)} known={s.read} predicted={g?.rest ?? null} checked={s.sent ? mine(s).slice(s.read) : undefined} />
        <div className="pg-actions">
          <PgButton primary onClick={() => dispatch({ type: "read" })} disabled={s.sent || s.read >= s.len}>Read 4 characters</PgButton>
          <PgButton onClick={() => dispatch({ type: "send" })} disabled={s.sent}>Next customer asks for a reset</PgButton>
          <PgButton onClick={() => dispatch({ type: "restart", startMs: Date.now(), osHex: osHex() })}>Restart the service now</PgButton>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Seeds that still fit (log scale)</span>
        <Space s={s} />
        <p className="srn-why">{text}</p>
      </div>

      <div className="pg-card">
        <span className="label">{s.sent ? "The next customer's token" : "Your guess for the next customer's token"}</span>
        <Token value={theirs(s)} known={0} predicted={g?.next ?? null} checked={s.sent ? theirs(s) : undefined} />
        <p className="srn-why" aria-live="polite">
          {!s.sent && (g ? "Written before it was issued. Now let the customer ask for it." : "Nothing to write yet.")}
          {s.sent && last && (last.right ? <><b className="srn-hit">Issued, and it is the one you wrote.</b> You could open that link before the customer does.</>
            : last.guessed ? <><b>Issued, and your guess was wrong.</b> A seed fitted by chance.</>
              : <><b>Issued.</b> You had no guess{s.gen === "os" ? ", and reading further would not have given you one" : ""}.</>)}
        </p>
        <dl className="srn-bits">
          <dt>Looks like</dt><dd><span className="srn-bar"><i style={{ width: `${(looks / 256) * 100}%` }} /></span>{looks} bits</dd>
          <dt>Left to guess</dt><dd><span className="srn-bar"><i className={real < 64 ? "low" : "ok"} style={{ width: `${Math.max(real > 0 ? 1.5 : 0, (real / 256) * 100)}%` }} /></span>{Math.round(real)} bits</dd>
        </dl>
      </div>

      {s.log.length > 0 && <div className="pg-result"><span className="label">What your reading was worth</span><Result log={s.log} /></div>}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="srn-goals">
          <li className={done.blind ? "done" : ""}>{done.blind ? "✓" : "○"} Write the next token while knowing nothing about the start.</li>
          <li className={done.minute ? "done" : ""}>{done.minute ? "✓" : "○"} Know the start minute, and do it from only 4 characters.</li>
          <li className={done.long ? "done" : ""}>{done.long ? "✓" : "○"} Do it again with 64-character tokens.</li>
          <li className={done.os ? "done" : ""}>{done.os ? "✓" : "○"} Try the same against the operating system.</li>
        </ul>
      </div>

      <p className="muted srn-small">The formula and the search are real and run in your browser on made-up tokens. The formula is a small one, chosen so that the whole search takes no time; common ones keep more state and need more output. The operating system&apos;s tokens come from your browser&apos;s <code>crypto.getRandomValues</code>.</p>

      <PgSources links={[
        { title: "RFC 4086", href: "https://www.rfc-editor.org/rfc/rfc4086" },
        { title: "Random number generators (simulation)", href: "https://eray.bilkent.edu.tr/playground/simulations/random-number-generators.html" },
        { title: "I Forgot Your Password", href: "https://www.usenix.org/conference/usenixsecurity12/technical-sessions/presentation/argyros" },
      ]} />

      <style>{`
        .srn-controls { display: flex; flex-wrap: wrap; gap: 10px 18px; }
        .srn-controls > * { display: grid; gap: 4px; align-content: start; justify-items: start; }
        .srn-token { display: flex; flex-wrap: wrap; gap: 3px; font-family: var(--f-code); font-size: .84rem; }
        .srn-token span { padding: 2px 5px; border: 1px solid var(--line); background: var(--surface); transition: background .2s var(--ease); }
        .srn-token .read { background: var(--accent); color: var(--accent-ink); border-color: var(--accent); }
        .srn-token .pred { border: 1px dashed var(--accent); color: var(--accent); }
        .srn-token .hit { border-color: var(--pain); background: var(--pain-bg); color: var(--pain); }
        .srn-token .bad { text-decoration: line-through; color: var(--ink-2); }
        .srn-token .none { color: var(--ink-2); }
        .srn-space { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; max-height: 190px; overflow: auto; }
        .srn-space li { display: grid; grid-template-columns: minmax(0, 13em) minmax(40px, 1fr) 9.5em; gap: 8px; align-items: center; font-size: .82rem; }
        .srn-space b { font-family: var(--f-code); font-size: .76rem; text-align: right; font-variant-numeric: tabular-nums; }
        .srn-bar { display: block; height: 8px; background: var(--surface-2); }
        .srn-bar i { display: block; height: 100%; background: var(--accent); transition: width .25s var(--ease); }
        .srn-bar i.low { background: var(--pain); } .srn-bar i.ok { background: var(--good); }
        .srn-why { margin: 0; font-size: .92rem; }
        .srn-hit { color: var(--pain); }
        .srn-bits { margin: 0; display: grid; grid-template-columns: 7em minmax(0, 1fr); gap: 4px 8px; font-size: .8rem; align-items: center; }
        .srn-bits dd { margin: 0; display: grid; grid-template-columns: minmax(0, 1fr) 5em; gap: 8px; align-items: center; font-family: var(--f-code); font-size: .76rem; }
        .srn-small { font-size: .78rem; margin: 0; }
        .srn-goals { list-style: none; padding-left: 0 !important; }
        .srn-goals li.done { color: var(--good); }
        @media (max-width: 520px) { .srn-space li { grid-template-columns: 1fr auto; } .srn-space .srn-bar { grid-column: 1 / -1; order: 3; } }
        @media (prefers-reduced-motion: reduce) { .srn-token span, .srn-bar i { transition: none; } }
      `}</style>
    </PgFrame>
  );
}
