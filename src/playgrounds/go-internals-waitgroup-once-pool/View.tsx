"use client";
import { useState, type ReactNode } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { INVS, MAX_SENDS, init, onceView, poolView, step, stepsOf, waitView, wrongFiles, type State, type Tab, type Version, type Who } from "./model";

type Guess = "now" | "all" | "panic";
const VERSIONS: Version[] = ["mistake", "fixed"];
const CODE: Record<Tab, Record<Version, string>> = {
  wait: { mistake: "go func() {\n    wg.Add(1)\n    defer wg.Done()\n    export(inv)\n}()", fixed: "wg.Go(func() {\n    export(inv)\n})" },
  once: { mistake: "var key = sync.OnceValues(\n    fetchKey)", fixed: "lock\nif there is no key: fetch it\nkeep it only if err == nil" },
  pool: { mistake: "render: Get, write, Put\nthen: save what it returned", fixed: "Get, write\nsave\nPut" },
};
const NAME: Record<Tab, Record<Version, string>> = {
  wait: { mistake: "Add in the goroutine", fixed: "wg.Go" },
  once: { mistake: "Once", fixed: "Keep only a success" },
  pool: { mistake: "Put, then use", fixed: "Use, then Put" },
};

const Box = ({ on, bad, children }: { on?: boolean; bad?: boolean; children: ReactNode }) => <span className={"gisy-box" + (on ? " on" : "") + (bad ? " bad" : "")}>{children}</span>;

function Panel({ st, v }: { st: State; v: Version }) {
  let status = "", bad = false, body: ReactNode;
  if (st.tab === "wait") {
    const w = waitView(st.order, v);
    bad = w.atReturn !== null && w.atReturn < 3;
    status = w.main === "returned" ? `Wait returned with ${w.atReturn} of 3 stored` : w.main === "waiting" ? `main waits, ${w.counter} to go` : "main is not at Wait yet";
    body = <><p className="gisy-big">counter <b>{w.counter}</b></p><div className="gisy-boxes">{INVS.map((i) => <Box key={i} on={w.saved.includes(i)}>{i} {w.saved.includes(i) ? "stored" : "not yet"}</Box>)}</div></>;
  } else if (st.tab === "once") {
    const o = onceView(st.sends, v), failed = o.results.filter((x) => !x).length;
    bad = st.sends.some((up, i) => up && !o.results[i]);
    status = st.sends.length === 0 ? "no request yet" : `${failed} of ${o.results.length} failed, ${o.calls} ${o.calls === 1 ? "call" : "calls"} to the key service`;
    body = <><p className="gisy-big">it remembers <b>{o.has === "key" ? "the key" : o.has === "error" ? "the error" : "nothing"}</b></p><div className="gisy-boxes">{o.results.map((ok, i) => <Box key={i} on={ok} bad={!ok}>{i + 1} {ok ? "ok" : "failed"}</Box>)}</div></>;
  } else {
    const p = poolView(st.steps, v), wrong = wrongFiles(p);
    bad = wrong.length > 0;
    status = wrong.length ? `file ${wrong[0]} contains invoice ${p.saved[wrong[0]]}` : `${INVS.filter((i) => p.saved[i]).length} of 3 files stored, all correct`;
    body = (
      <>
        <div className="gisy-boxes">{p.buffers.length === 0 ? <Box>no buffer yet</Box> : p.buffers.map((b, i) => <Box key={i} on={!b.free}>buffer {i + 1}: invoice {b.holds}, {b.free ? "in the pool" : "taken"}</Box>)}</div>
        <div className="gisy-boxes">{INVS.map((i) => <Box key={i} on={p.saved[i] === i} bad={p.saved[i] !== undefined && p.saved[i] !== i}>file {i}: {p.saved[i] ?? "–"}</Box>)}</div>
      </>
    );
  }
  return (
    <div className="pg-side">
      <header><h4>{NAME[st.tab][v]}</h4></header>
      <pre className="gisy-code">{CODE[st.tab][v]}</pre>
      {body}
      <p className={"gisy-status" + (bad ? " bad" : "")} aria-live="polite">{status}</p>
    </div>
  );
}

export default function SyncToolsPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const w = waitView(st.order, "mistake"), o = onceView(st.sends, "mistake"), of = onceView(st.sends, "fixed"), p = poolView(st.steps, "mistake"), pf = poolView(st.steps, "fixed");
  const lost = st.sends.filter((up, i) => up && !o.results[i]).length;
  const goals: [string, boolean][] = [
    ["Make Wait return before all three files are stored", st.found.early],
    ["Bring the key service back and still get a failure", st.found.stuck],
    ["Put one customer's invoice into another customer's file", st.found.mixed],
    ["Store all three with the Pool mistake in place, and no harm done", st.found.lucky],
  ];
  return (
    <PgFrame title="You are the scheduler" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}>
      <PgPredict<Guess>
        question="main starts three goroutines. The first line of each one is wg.Add(1). main reaches wg.Wait() before any of them has run. What does Wait do?"
        options={[{ value: "now", label: "Returns at once" }, { value: "all", label: "Waits for all three" }, { value: "panic", label: "Panics" }]}
        value={guess} onChange={setGuess} revealed={w.main !== "not there yet"} answer="now"
        explain={<>Wait looks at a counter. Nobody has added to it yet, so it is 0, and 0 means finished.</>}
      />
      <PgChoice<Tab> label="Which question" value={st.tab} onChange={(tab) => dispatch({ type: "tab", tab })}
        options={[{ value: "wait", label: "All finished? WaitGroup" }, { value: "once", label: "Happened once? Once" }, { value: "pool", label: "Can I reuse it? Pool" }]} />

      <div className="pg-card">
        <span className="label">{st.tab === "once" ? "Send export requests" : "Choose who runs next"}</span>
        {st.tab === "wait" && <div className="pg-actions">{(["main", ...INVS] as Who[]).map((x) => <PgButton key={x} primary={x === "main"} disabled={st.order.includes(x)} onClick={() => dispatch({ type: "run", who: x })}>{x === "main" ? "main: wg.Wait()" : `goroutine ${x}`}</PgButton>)}</div>}
        {st.tab === "once" && (
          <>
            <PgChoice<"up" | "down"> label="Key service" value={st.up ? "up" : "down"} onChange={(v) => dispatch({ type: "service", up: v === "up" })} options={[{ value: "down", label: "key service is down" }, { value: "up", label: "key service is up" }]} />
            <div className="pg-actions"><PgButton primary disabled={st.sends.length >= MAX_SENDS} onClick={() => dispatch({ type: "send" })}>Send a request</PgButton></div>
          </>
        )}
        {st.tab === "pool" && <div className="pg-actions">{INVS.map((x) => { const n = stepsOf(st, x); return <PgButton key={x} primary={n < 2} disabled={n >= 2} onClick={() => dispatch({ type: "step", who: x })}>{x}: {n === 0 ? "render" : n === 1 ? "save" : "done"}</PgButton>; })}</div>}
        <div className="pg-actions"><PgButton onClick={() => dispatch({ type: "clear" })}>Start this one again</PgButton></div>
        <p className="pg-note">Both versions below get the same order.</p>
      </div>
      <div className="gisy-sides">{VERSIONS.map((v) => <Panel key={v} st={st} v={v} />)}</div>

      {(st.order.length > 0 || st.sends.length > 0 || st.steps.length > 0) && (
        <div className="pg-result">
          <span className="label">Your run, in your numbers</span>
          <p>
            {w.atReturn !== null && <>With Add in the goroutine, Wait returned after <b>{w.atReturn} of 3</b> files. </>}
            {st.sends.length > 0 && <>Once failed {o.results.filter((x) => !x).length} of {st.sends.length} requests, {lost} of them while the service was up. The other version failed {of.results.filter((x) => !x).length}. </>}
            {st.steps.length > 0 && <>The early Put used {p.buffers.length} {p.buffers.length === 1 ? "buffer" : "buffers"} and stored {wrongFiles(p).length} wrong {wrongFiles(p).length === 1 ? "file" : "files"}. The late Put used {pf.buffers.length}. </>}
          </p>
          <p className="pg-takeaway">Count before you start the work. Remember only an answer that is final. Give back only what nobody reads any more.</p>
        </div>
      )}

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="gisy-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul>
      </div>
      <PgSources links={[
        { title: "The Deadlock Empire", href: "https://deadlockempire.github.io/" },
        { title: "VictoriaMetrics on sync.Pool", href: "https://victoriametrics.com/blog/go-sync-pool/" },
      ]} />
      <style>{`
        .gisy-sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr)); gap: 12px; }
        .gisy-code { margin: 0; border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; font-family: var(--f-code); font-size: .7rem; line-height: 1.45; white-space: pre-wrap; }
        .gisy-big { margin: 0; font-size: .95rem; }
        .gisy-big b { font-family: var(--f-code); }
        .gisy-boxes { display: flex; flex-wrap: wrap; gap: 4px; }
        .gisy-box { border: 1px dashed var(--line); background: var(--surface); padding: 2px 6px; font-family: var(--f-code); font-size: .68rem; }
        .gisy-box.on { border: 1px solid var(--good); background: var(--good-bg); color: var(--good); }
        .gisy-box.bad { border: 1px solid var(--pain); background: var(--pain-bg); color: var(--pain); }
        .gisy-status { margin: 0; font-size: .92rem; border-left: 3px solid var(--line); padding-left: 8px; }
        .gisy-status.bad { border-left-color: var(--pain); color: var(--pain); }
        .gisy-goals { list-style: none; padding-left: 0 !important; }
        .gisy-goals li.done { color: var(--good); }
      `}</style>
    </PgFrame>
  );
}
