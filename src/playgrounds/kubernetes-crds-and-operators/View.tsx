"use client";
import { useState } from "react";
import { PgButton, PgChoice, PgFrame, PgLog, PgPredict, PgSources, useModel } from "../kit";
import { decide, findDb, init, stableName, step, strays, type State } from "./model";

type Guess = "none" | "one" | "two";
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function takeaway(s: State): string {
  const stray = strays(s).length, db = findDb(s);
  if (!s.shop && stray) return s.settings.finalizer
    ? "The object is gone, and a database is still billed that it never knew about. The finalizer cleaned up what the operator could find. It could not find this one."
    : "The object is gone, and nobody is left who knows about the database. A finalizer would have held the object until the cleanup was done.";
  if (!s.shop) return s.made ? "The object is gone and nothing is billed. The finalizer kept the object until the database was deleted." : "There is no object and no database.";
  if (stray) return "You pay for a database that no pass can find. The operator remembered its work in a place that it had not written yet. Derive the name from the object, and the next pass finds it.";
  if (s.crashedOrder && db) return `The operator crashed at the worst moment, and there is still one database. The next pass looked for ${stableName(s.shop.uid)} and found it.`;
  if (s.last === "none" && s.shop.ready) return "Wanted and found are the same, so the pass did nothing. You can run it a hundred times.";
  return "Each pass looks at what exists now and takes one step. It does not ask what happened before.";
}

export default function OperatorPlayground() {
  const { state: s, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<Guess | null>(null);
  const shop = s.shop, db = findDb(s), lost = strays(s), next = decide(s);
  const crashOrder = () => { dispatch({ type: "arm" }); dispatch({ type: "pass", times: 3 }); dispatch({ type: "pass" }); };
  const goals: [string, boolean][] = [
    ["Pay for two databases after one crash", s.found.twice],
    ["Survive the same crash with one database, and reach Ready", s.found.survived],
    ["Run a pass that has nothing to do", s.found.quiet],
    ["Delete the object and leave a database behind", s.found.orphan],
    ["Delete the object and leave nothing behind", s.found.cleaned],
  ];
  return (
    <PgFrame title="One safe step" onReset={() => { setGuess(null); dispatch({ type: "reset" }); }}
      toolbar={<PgButton primary disabled={!shop || shop.deleting || !!db || lost.length > 0 || s.armed} onClick={crashOrder}>Crash during the order</PgButton>}>
      <PgPredict<Guess>
        question="The operator gives each database a random name. It orders one from the cloud provider, and crashes before it writes the name down. It restarts and runs again. How many databases do you pay for?"
        options={[{ value: "none", label: "None" }, { value: "one", label: "One" }, { value: "two", label: "Two" }]}
        value={guess} onChange={setGuess} revealed={s.found.twice || s.found.survived} answer="two"
        explain={<>The next pass found no name in the status and could not recognise the first database, so it ordered again. With a name made from the object&apos;s UID, it would look there first and find it.</>}
      />
      <div className="kop-set">
        <div className="pg-card"><span className="label">Name of the cloud database</span>
          <PgChoice<"random" | "uid"> label="Name of the cloud database" value={s.settings.stable ? "uid" : "random"} onChange={(v) => dispatch({ type: "set", patch: { stable: v === "uid" } })}
            options={[{ value: "random", label: "Random each time" }, { value: "uid", label: "Made from the object's UID" }]} /></div>
        <div className="pg-card"><span className="label">Finalizer</span>
          <PgChoice<"off" | "on"> label="Finalizer" value={s.settings.finalizer ? "on" : "off"} onChange={(v) => dispatch({ type: "set", patch: { finalizer: v === "on" } })}
            options={[{ value: "off", label: "None" }, { value: "on", label: "Added before the order" }]} /></div>
      </div>
      <div className="kop-world">
        <section className="pg-card" aria-label="The custom object">
          <span className="label">ShopDatabase acme</span>
          {shop ? (
            <dl className="kop-dl">
              <div><dt>uid</dt><dd>{shop.uid}</dd></div>
              <div><dt>spec.size</dt><dd>{shop.size} GB</dd></div>
              <div><dt>finalizers</dt><dd>{shop.finalizer ? "cleanup" : "none"}</dd></div>
              <div><dt>status.database</dt><dd>{shop.dbName ?? "empty"}</dd></div>
              <div><dt>status Ready</dt><dd>{shop.deleting ? "deleting" : shop.ready ? "True" : "False"}</dd></div>
            </dl>
          ) : <p className="pg-empty">The object does not exist.</p>}
          <div className="pg-actions">
            {shop ? <>
              <PgButton disabled={shop.deleting} onClick={() => dispatch({ type: "resize" })}>Change size</PgButton>
              <PgButton disabled={shop.deleting} onClick={() => dispatch({ type: "delete" })}>Delete object</PgButton>
            </> : <PgButton onClick={() => dispatch({ type: "create" })}>Create it again</PgButton>}
          </div>
        </section>
        <section className="pg-card" aria-label="What exists">
          <span className="label">What exists</span>
          <ul className="kop-list">
            {s.cloud.map((d) => (
              <li key={d.name} className={d === db ? "" : "stray"}><b>{d.name}</b><small>{d.size} GB at the cloud provider, {d === db ? "found by the operator" : "billed, and nobody knows it"}</small></li>))}
            {s.secret && <li><b>Secret acme-db</b><small>in the cluster</small></li>}
            {s.cloud.length === 0 && !s.secret && <li className="empty"><small>nothing yet</small></li>}
          </ul>
          <div className="pg-actions">
            <PgButton disabled={!s.secret} onClick={() => dispatch({ type: "loseSecret" })}>Delete the Secret</PgButton>
            <PgButton disabled={!db} onClick={() => dispatch({ type: "loseDb" })}>Delete the database</PgButton>
          </div>
        </section>
      </div>
      <div className="pg-card">
        <span className="label">The operator</span>
        <p className="kop-next">The next pass would conclude: <b>{next.why}</b></p>
        <div className="pg-actions">
          <PgButton onClick={() => dispatch({ type: "pass" })}>Run one pass</PgButton>
          <PgButton onClick={() => dispatch({ type: "pass", times: 8 })}>Run until nothing is left to do</PgButton>
          <PgButton onClick={() => dispatch({ type: "arm" })}>{s.armed ? "Crash planned: cancel" : "Crash after the next change"}</PgButton>
        </div>
      </div>
      <PgLog entries={s.log} empty="Predict first. Then crash the operator, or run one pass." reduced={reduced} />
      <div className="pg-result" aria-live="polite">
        <span className="label">Your operator, in your numbers</span>
        <p>{count(s.passes, "pass", "passes")}, {count(s.steps, "step")}, {count(s.crashes, "crash", "crashes")}. You ordered <b>{count(s.made, "database")}</b>, pay for <b>{s.cloud.length}</b>, and <b>{lost.length}</b> of them {lost.length === 1 ? "is" : "are"} forgotten.</p>
        <p className="pg-takeaway">{takeaway(s)}</p>
      </div>
      <div className="pg-req"><span className="label">Challenges</span>
        <ul className="kop-goals">{goals.map(([t, done]) => <li key={t} className={done ? "done" : ""}>{done ? "✓" : "○"} {t}</li>)}</ul></div>
      <PgSources links={[
        { title: "the reconcile loop lab of iximiuz Labs", href: "https://labs.iximiuz.com/courses/kubelings-dbd840c8/module-07/reconcile-loop" },
        { title: "the operator pattern page of the Kubernetes docs", href: "https://kubernetes.io/docs/concepts/extend-kubernetes/operator/" },
      ]} />
      <style>{`
        .kop-set, .kop-world { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
        .kop-dl { margin: 0; display: grid; gap: 3px; }
        .kop-dl div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 10px; border-bottom: 1px solid var(--line); font-family: var(--f-code); font-size: .74rem; }
        .kop-dl dt { color: var(--ink-2); }
        .kop-dl dd { margin: 0; font-weight: 600; }
        .kop-list { list-style: none; margin: 0; padding: 0 !important; display: grid; gap: 6px; }
        .kop-list li { margin: 0; padding: 5px 8px; border: 1px solid var(--line); border-left: 3px solid var(--good); background: var(--surface); display: grid; }
        .kop-list li.stray { border-left-color: var(--pain); background: var(--pain-bg); }
        .kop-list li.empty { border-left-color: var(--line); }
        .kop-list b { font-family: var(--f-code); font-size: .78rem; overflow-wrap: anywhere; }
        .kop-list small { color: var(--ink-2); }
        .kop-next { margin: 0; }
        .kop-goals { list-style: none; padding-left: 0 !important; }
        .kop-goals li.done { color: var(--good); }
        @media (max-width: 700px) { .kop-set, .kop-world { grid-template-columns: minmax(0, 1fr); } }
      `}</style>
    </PgFrame>
  );
}
