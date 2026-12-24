"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { MAX_LITERAL, TENANTS, built, init, live, sent, step, wrong, type Arr, type How, type Slice, type State, type Tenant } from "./model";

type Guess = "own" | "other" | "both";
const short = (c: string | null) => (c === null ? "" : c in KEY ? KEY[c as Tenant] : c.toUpperCase());
const KEY: Record<Tenant, string> = { acme: "ACM", globex: "GLO", initech: "INI" };
const say = (c: string | null) => (c === null ? "empty" : c in KEY ? `${c}'s key` : c);

function Memory({ arr, st, label }: { arr: Arr; st: State; label: string }) {
  const on: [string, Slice][] = [["base", st.base] as [string, Slice], ...TENANTS.flatMap((t): [string, Slice][] => (st.requests[t] ? [[t, st.requests[t]!]] : []))].filter(([, s]) => s.arr === arr.id);
  const cols = { gridTemplateColumns: `repeat(${arr.cells.length}, minmax(0, 1fr))` };
  return (
    <div className="gisl-mem">
      <span className="gisl-name">{label}: {arr.cells.length} slots</span>
      <div className="gisl-row" style={cols} role="img" aria-label={`${label}: ${arr.cells.map(say).join(", ")}`}>
        {arr.cells.map((c, i) => (
          <span key={i} className={(c === null ? "empty" : c in KEY ? "key" : "") + (st.last?.arr === arr.id && st.last.slot === i ? " hit" : "") + (st.last?.arr === arr.id && st.last.slot === i && st.last.overwrote ? " over" : "")}>{short(c)}</span>
        ))}
      </div>
      {on.map(([name, s]) => (
        <div key={name} className="gisl-row bars" style={cols}>
          <i style={{ gridColumn: `1 / span ${s.len}` }}>{name}</i>
          {s.cap > s.len && <i className="spare" style={{ gridColumn: `${s.len + 1} / span ${s.cap - s.len}` }}>spare</i>}
        </div>
      ))}
    </div>
  );
}

function Result({ st }: { st: State }) {
  const b = built(st);
  if (b.length < 2) return <p className="pg-empty">Append for at least two tenants to see what each request sends.</p>;
  const bad = b.filter((t) => wrong(st, t));
  const arrays = new Set(b.map((t) => st.requests[t]!.arr)).size;
  const n = st.base.len;
  return (
    <div className="pg-result" aria-live="polite">
      <span className="label">Your run, in your numbers</span>
      <p>
        base has length {n} and capacity {st.base.cap}. You built {b.length} requests in {arrays} {arrays === 1 ? "array" : "arrays"} and copied {st.copied} headers.{" "}
        {bad.length ? <><b>{bad.length} of {b.length}</b> now {bad.length === 1 ? "sends" : "send"} the wrong last header.</> : <><b>All {b.length}</b> send their own key.</>}
      </p>
      <p className="pg-takeaway">
        {bad.length ? `base had ${st.base.cap - n === 1 ? "a spare slot" : "spare slots"}, so append wrote into the array it was given. Every tenant wrote slot ${n}, and the last write won.`
          : st.how === "capped" ? `base[:${n}:${n}] has no spare capacity, so every append had to move to its own array. The price is one copy of ${n} headers per request.`
          : `Each append had to move, because base had no spare slot when it was called. The code is the same as in the run that leaks. Add one shared header and try again.`}
      </p>
    </div>
  );
}

export default function SlicesPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const b = built(st);
  const arrays = live(st);
  const l = st.last;
  const n = st.base.len;
  const goals: [string, boolean][] = [
    ["Make one tenant's request send another tenant's key", st.found.leak],
    ["Keep plain append and get every key right", st.found.lucky],
    ["Keep the spare slots in base and get every key right", st.found.fixed],
    ["Change header 1 for base by writing through a tenant's slice", st.found.front],
  ];
  return (
    <PgFrame title="Whose array is it?" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="base holds 4 shared headers in an array with 6 slots. You append acme's key to base, then globex's key to base. Which key does acme's request send?"
        options={[{ value: "own", label: "acme's" }, { value: "other", label: "globex's" }, { value: "both", label: "Both keys" }]}
        value={guess} onChange={setGuess} revealed={st.found.leak} answer="other"
        explain={<>Both appends started from base, which ends at slot 4. There was room, so both wrote the same slot of the same array. acme's slice still covers that slot.</>}
      />

      <div className="pg-card">
        <span className="label">Build one request per tenant</span>
        <PgChoice<How> label="Expression passed to append" value={st.how} onChange={(how) => dispatch({ type: "how", how })}
          options={[{ value: "plain", label: "append(base, key)" }, { value: "capped", label: `append(base[:${n}:${n}], key)` }]} />
        <div className="pg-actions">
          {TENANTS.map((t) => <PgButton key={t} primary={!st.requests[t]} onClick={() => dispatch({ type: "tenant", who: t })}>Append for {t}</PgButton>)}
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Memory</span>
        {arrays.map((a, i) => <Memory key={a.id} arr={a} st={st} label={`array ${i + 1}`} />)}
        <p className="gisl-last" aria-live="polite">
          {l ? <><code>{l.text}</code> {l.slot === 0 && l.text.includes("[0]") ? "wrote slot 0 in place" : l.moved ? "found no room: new array, copy, write" : `had room: wrote slot ${l.slot} in place`}{l.overwrote ? <b> and replaced {say(l.overwrote)}</b> : ""}.</> : "Solid bar: length. Dashed bar: spare capacity that append may use."}
        </p>
      </div>

      {b.length > 0 && (
        <div className="pg-card">
          <span className="label">What each request sends</span>
          <ul className="gisl-req">
            {b.map((t) => {
              const cells = sent(st, t)!;
              return (
                <li key={t} className={wrong(st, t) ? "bad" : ""}>
                  <b>{t}</b><span>{cells.map(short).join(" ")}{wrong(st, t) ? `: ends with ${say(cells[cells.length - 1])}` : ""}</span>
                  <PgButton onClick={() => dispatch({ type: "rewrite", who: t })}>Change its header 1</PgButton>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <Result st={st} />

      <div className="pg-card">
        <span className="label">Change the base</span>
        <label className="gisl-slider">
          <span>Start over with a literal of <b>{st.literal}</b> headers</span>
          <input type="range" min={1} max={MAX_LITERAL} value={st.literal} onChange={(e) => dispatch({ type: "literal", n: Number(e.target.value) })} />
        </label>
        <div className="pg-actions"><PgButton disabled={st.base.len === st.base.cap && st.base.cap > MAX_LITERAL} onClick={() => dispatch({ type: "share" })}>base = append(base, shared header)</PgButton></div>
        <p className="pg-note">base now: len {n}, cap {st.base.cap}. A literal has no spare slots. One append doubles the array.</p>
      </div>

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="gisl-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "the Go blog on slice internals", href: "https://go.dev/blog/slices-intro" },
        { title: "VictoriaMetrics on slice growth", href: "https://victoriametrics.com/blog/go-slice/" },
      ]} />
      <style>{`
        .gisl-mem { display: grid; gap: 3px; min-width: 0; }
        .gisl-name { font-family: var(--f-code); font-size: .68rem; color: var(--ink-2); }
        .gisl-row { display: grid; gap: 2px; min-width: 0; }
        .gisl-row > span { border: 1px solid var(--line); background: var(--surface); height: 30px; display: grid; place-items: center; font-family: var(--f-code); font-size: .62rem; min-width: 0; overflow: hidden; }
        .gisl-row > span.empty { border-style: dashed; }
        .gisl-row > span.key { background: var(--accent); color: var(--accent-ink); }
        .gisl-row > span.hit { outline: 2px solid var(--ink); outline-offset: -2px; }
        .gisl-row > span.over { background: var(--pain-bg); color: var(--pain); outline-color: var(--pain); }
        .gisl-row.bars i { font-style: normal; font-family: var(--f-code); font-size: .6rem; line-height: 1.3; border-top: 3px solid var(--accent); overflow: hidden; white-space: nowrap; min-width: 0; }
        .gisl-row.bars i.spare { border-top: 3px dashed var(--ink-2); color: var(--ink-2); }
        .gisl-last { margin: 0; font-size: .92rem; }
        .gisl-req { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
        .gisl-req li { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: center; border-left: 3px solid var(--good); padding-left: 8px; }
        .gisl-req li.bad { border-left-color: var(--pain); }
        .gisl-req li.bad span { color: var(--pain); }
        .gisl-req span { font-family: var(--f-code); font-size: .72rem; flex: 1 1 12em; min-width: 0; }
        .gisl-slider { display: grid; gap: 2px; }
        .gisl-slider span { font-family: var(--f-code); font-size: .72rem; }
        .gisl-slider input { width: 100%; accent-color: var(--accent); }
        .gisl-goals { list-style: none; padding-left: 0 !important; }
        .gisl-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
