"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ANSWER, CHALLENGES, breaking, compiles, init, reachable, refusal, step, type Change, type Door, type Guess, type Version, type Vis, type Where } from "./model";

const CSS = `
.rmc-tree { font-family: var(--f-code); font-size: .76rem; border: 1px solid var(--line); background: var(--bg); padding: 8px 10px; margin: 0; list-style: none; display: grid; gap: 4px; overflow-wrap: anywhere; }
.rmc-tree li.in { padding-left: 1.4em; }
.rmc-tree li b { color: var(--accent); }
.rmc-eyes { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rmc-eyes li { border: 1px solid var(--line); background: var(--surface); padding: 6px 8px; display: grid; gap: 2px; font-size: .84rem; }
.rmc-eyes li.yes { border-color: var(--good); }
.rmc-eyes li.no { border-style: dashed; }
.rmc-eyes li.bad { border-color: var(--pain); background: var(--pain-bg); }
.rmc-eyes code { font-size: .72rem; overflow-wrap: anywhere; }
.rmc-fresh li { animation: pg-hop .3s var(--ease) both; }
.rmc-v { border-left: 3px solid var(--good); padding: 6px 10px; font-size: .9rem; margin: 0; }
.rmc-v.bad { border-color: var(--pain); background: var(--pain-bg); }
.rmc-goals { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.rmc-goals li { font-size: .9rem; padding-left: 1.6em; position: relative; }
.rmc-goals li::before { content: "○"; position: absolute; left: 0; color: var(--ink-2); }
.rmc-goals li.met::before { content: "✓"; color: var(--good); font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .rmc-fresh li { animation: none; } }
`;

const DOORS: { value: Door; label: string }[] = [{ value: "mod", label: "mod transport" }, { value: "pub mod", label: "pub mod transport" }];
const VISES: { value: Vis; label: string }[] = [{ value: "private", label: "fn" }, { value: "crate", label: "pub(crate) fn" }, { value: "pub", label: "pub fn" }];
const CHANGES: Record<Change, string> = { param: "backoff_ms takes one more argument", charge: "charge takes one more argument", refund: "add a new method, refund" };
const VERSIONS: Version[] = ["1.4.1", "1.5.0", "2.0.0"];
const WHERE: Record<Where, { name: string; why: string }> = {
  locked: { name: "CI, with Cargo.lock in the repository", why: "The lock file says 1.4.0, so 1.4.0 it is." },
  fresh: { name: "A new checkout without Cargo.lock", why: "Cargo picks the newest version that \"1.4\" accepts." },
  updated: { name: "After cargo update", why: "The same choice, made on purpose." },
};
const FN: Record<Vis, string> = { private: "", crate: "pub(crate) ", pub: "pub " };

export default function ModulesAndCargo() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const no = refusal(st);
  const open = reachable(st);
  const lib = compiles(st);
  const rel = st.releases;
  const broken = rel.reduce((n, r) => n + r.broken, 0);
  const now = Array.isArray(st.shown) ? st.shown.filter((b) => !b.ok).length : 0;
  return (
    <PgFrame title="Who breaks when you publish?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <p className="pg-rule">
        You own the library <code>paygate</code>, now at 1.4.0. The team behind <code>checkout</code> uses whatever it can reach, and asks for <code>paygate = &quot;1.4&quot;</code>.{" "}
        <b>Decide who sees what, change something, and publish.</b>
      </p>

      <PgPredict<Guess>
        question="Everything is pub. You add an argument to the internal function backoff_ms and publish 1.4.1. Checkout changes nothing. Which of its builds break?"
        options={[{ value: "none", label: "None" }, { value: "some", label: "Those without a lock file" }, { value: "all", label: "All of them" }]}
        value={st.guess} onChange={(guess) => dispatch({ type: "guess", guess })}
        revealed={st.revealed} answer={ANSWER}
        explain="Checkout could reach backoff_ms, so it used it. Cargo.lock keeps a build on 1.4.0. Without it, or after cargo update, Cargo takes 1.4.1, because the number says that nothing breaks."
      />

      <div className="pg-grid">
        <div className="pg-card">
          <span className="label">Who may see backoff_ms?</span>
          <PgChoice<Door> label="The module" value={st.door} options={DOORS} onChange={(door) => dispatch({ type: "door", door })} />
          <PgChoice<Vis> label="The function" value={st.vis} options={VISES} onChange={(vis) => dispatch({ type: "vis", vis })} />
          <ul className="rmc-tree" aria-label="Module tree of paygate">
            <li>crate paygate</li>
            <li className="in">pub use client::Client</li>
            <li className="in"><b>{st.door}</b> transport</li>
            <li className="in" style={{ paddingLeft: "2.8em" }}><b>{FN[st.vis]}</b>fn backoff_ms</li>
          </ul>
        </div>
        <div className="pg-card" aria-live="polite">
          <span className="label">Who can call it</span>
          <ul className="rmc-eyes">
            <li className={lib ? "yes" : "bad"}><b>Your own client module</b>{lib ? <span>Can, and has to.</span> : <code>error[E0603]: function `backoff_ms` is private</code>}</li>
            <li className={open ? "yes" : "no"}><b>checkout, another crate</b>{no ? <code>{no}</code> : <span>Can. So one day it does.</span>}</li>
          </ul>
        </div>
      </div>

      <div className="pg-card">
        <span className="label">Change the library</span>
        <PgChoice<Change> label="Change" value={st.change} options={(Object.keys(CHANGES) as Change[]).map((c) => ({ value: c, label: CHANGES[c] }))} onChange={(change) => dispatch({ type: "change", change })} />
        <span className="label">Call it</span>
        <PgChoice<Version> label="Version" value={st.version} options={VERSIONS.map((v) => ({ value: v, label: v }))} onChange={(version) => dispatch({ type: "version", version })} />
        <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "publish" })}>Publish {st.version}</PgButton></div>
      </div>

      {st.shown === "refused" && <p className="rmc-v bad" role="status"><b>Not published.</b> <code>cargo publish</code> builds the crate first, and your own client cannot call the function. Another module needs at least <code>pub(crate)</code>.</p>}
      {Array.isArray(st.shown) && (
        <div className="pg-card" aria-live="polite">
          <span className="label">Checkout builds, with its code unchanged</span>
          <ul key={st.runs} className={"rmc-eyes" + (reduced ? "" : " rmc-fresh")}>
            {st.shown.map((b, i) => (
              <li key={b.where} className={b.ok ? "yes" : "bad"} style={{ animationDelay: `${i * 90}ms` }}>
                <span><b>{WHERE[b.where].name}:</b> {b.ok ? "builds" : "does not build"} with {b.version}</span>
                <span>{b.where !== "locked" && st.version === "2.0.0" ? "\"1.4\" does not accept 2.0.0, so Cargo stays on 1.4.0." : WHERE[b.where].why}</span>
                {!b.ok && <code>error[E0061]: this {st.change === "charge" ? "method takes 2 arguments but 1 argument was" : "function takes 2 arguments but 1 argument was"} supplied</code>}
              </li>
            ))}
          </ul>
          <p className={"rmc-v" + (now ? " bad" : "")}>
            {now ? "Checkout did nothing, and its build is red. The number promised that 1.x users could update."
              : st.version === "2.0.0" ? (breaking(st) ? "Nobody is surprised. Checkout edits its calls on the day it asks for 2.0." : "Nobody breaks. Nobody gets the change either, until they ask for 2.0.")
                : st.change === "refund" ? "Adding something breaks nobody here." : "The change is real, and nobody outside can tell."}
          </p>
        </div>
      )}

      <div className="pg-card">
        <span className="label">Challenges</span>
        <ul className="rmc-goals">{CHALLENGES.map((c) => <li key={c.id} className={st.done.includes(c.id) ? "met" : ""}>{c.text}</li>)}</ul>
      </div>

      {rel.length > 0 && (
        <div className="pg-result" aria-live="polite">
          <span className="label">Your numbers</span>
          <p>You published {rel.length} release{rel.length === 1 ? "" : "s"}, and {broken} of {rel.length * 3} builds broke. In {rel.filter((r) => r.setup.door === "pub mod" && r.setup.vis === "pub").length} of them, checkout could reach your internal function.</p>
          <p className="pg-takeaway">What others can reach is a promise, and the version number says whether you kept it. Cargo.toml says which versions checkout would accept, and Cargo.lock says which one it gets.</p>
        </div>
      )}

      <p className="pg-note">The model treats every release as the next one after 1.4.0. Adding a method is called a minor change, so 1.5.0 is its usual number.</p>
      <PgSources links={[
        { title: "The Cargo Book on dependency resolution", href: "https://doc.rust-lang.org/cargo/reference/resolver.html" },
        { title: "its chapter on SemVer compatibility", href: "https://doc.rust-lang.org/cargo/reference/semver.html" },
        { title: "The Rust Book, chapter 7", href: "https://doc.rust-lang.org/book/ch07-02-defining-modules-to-control-scope-and-privacy.html" },
      ]} />
    </PgFrame>
  );
}
