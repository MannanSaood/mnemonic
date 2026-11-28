"use client";
import { useState } from "react";
import { PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import {
  APPLIES, CELLS, ELEMENTS, FEATURE_LIST, GOALS, KIND_NAME, LETTERS, STRIDE, THREATS, ZONE_NAME,
  attacker, challenges, controlOf, elementById, featureListAttack, init, score, status, step, summary, threatById,
  type Element, type State, type Status, type Zone,
} from "./model";

const STATUS_TEXT: Record<Status | "created", string> = {
  unfound: "not found",
  open: "open",
  wrong: "open · control misses",
  mitigated: "closed",
  accepted: "accepted risk",
  created: "you created this",
};

/* ---------------- one element of the data-flow diagram ---------------- */

function ElementButton({ e, st, onSelect }: { e: Element; st: State; onSelect: () => void }) {
  const cells = APPLIES[e.kind].map((l) => `${e.id}:${l}`);
  const asked = cells.filter((c) => st.asked.includes(c)).length;
  const threats = THREATS.filter((t) => t.cells.some((c) => cells.includes(c)) && st.found.includes(t.id));
  const hot = threats.some((t) => ["open", "wrong"].includes(status(st, t.id)));
  return (
    <button className={`tm-el tm-${e.kind}` + (hot ? " hot" : "")} aria-pressed={st.selected === e.id} onClick={onSelect}
      aria-label={`${e.name}, ${KIND_NAME[e.kind]}, ${asked} of ${cells.length} questions asked`}>
      <span className="tm-kind">{e.kind === "flow" ? "⇄ " : ""}{KIND_NAME[e.kind]}</span>
      <b>{e.name}</b>
      <span className="tm-sub">{e.sub}</span>
      <span className="tm-count">{asked}/{cells.length} asked{threats.length ? ` · ${threats.length} threat${threats.length > 1 ? "s" : ""}` : ""}</span>
    </button>
  );
}

function ZoneBox({ z, st, select }: { z: Zone; st: State; select: (id: string) => void }) {
  return (
    <div className={`tm-zone tm-z-${z}`}>
      <span className="label">{ZONE_NAME[z]}</span>
      {ELEMENTS.filter((e) => e.zone === z && e.kind !== "flow").map((e) => <ElementButton key={e.id} e={e} st={st} onSelect={() => select(e.id)} />)}
    </div>
  );
}

function Flow({ id, st, select }: { id: string; st: State; select: (id: string) => void }) {
  const e = elementById(id);
  return (
    <div className="tm-flowwrap">
      <span className="tm-boundary" aria-hidden="true">trust boundary</span>
      <ElementButton e={e} st={st} onSelect={() => select(e.id)} />
      <span className="tm-cross">{e.crosses}</span>
    </div>
  );
}

/* ---------------- ask the STRIDE questions of the selected element ---------------- */

function Asker({ st, ask, reduced }: { st: State; ask: (cell: string) => void; reduced: boolean }) {
  if (!st.selected) return <p className="pg-empty tm-hint">Click any box or arrow in the diagram to start asking questions about it.</p>;
  const e = elementById(st.selected);
  const ok = APPLIES[e.kind];
  const lastHere = st.last && st.last.startsWith(e.id + ":") ? st.last : null;
  const cell = lastHere ? CELLS[lastHere] : null;
  return (
    <div className="tm-asker">
      <p className="tm-small"><b>{e.name}</b> is a {KIND_NAME[e.kind]}. STRIDE per element asks it {ok.length === 6 ? "all six questions" : ok.join(" and ")}{e.crosses ? `, and it crosses a trust boundary (${e.crosses})` : ""}.</p>
      <div className="tm-letters">
        {LETTERS.map((l) => {
          const c = `${e.id}:${l}`;
          const on = ok.includes(l);
          const done = st.asked.includes(c);
          return (
            <button key={l} className={"pg-btn tm-letter" + (done ? " done" : "")} disabled={!on} onClick={() => ask(c)}
              aria-pressed={lastHere === c} title={on ? STRIDE[l].question : `Rarely meaningful for a ${KIND_NAME[e.kind]}`}>
              <b>{l}</b> {STRIDE[l].name}{done ? " ✓" : ""}
            </button>
          );
        })}
      </div>
      {lastHere && cell && (
        <div key={lastHere} className={"tm-answer " + cell.kind + (reduced ? "" : " anim")} aria-live="polite">
          <p className="tm-q">{STRIDE[lastHere.split(":")[1] as keyof typeof STRIDE].question}</p>
          {cell.kind === "threat" ? (
            <p><b>Threat found: {threatById(cell.threat).title}.</b> {threatById(cell.threat).story} Pick a control for it below.</p>
          ) : cell.kind === "baseline" ? (
            <p><b>Covered by the feature list.</b> {cell.text}</p>
          ) : (
            <p><b>Nothing new here.</b> {cell.text}</p>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------------- threats found, each with a choice of control ---------------- */

function ThreatCard({ id, st, choose }: { id: string; st: State; choose: (c: string) => void }) {
  const t = threatById(id);
  const s = status(st, id);
  const c = controlOf(st, id);
  const missed = !st.found.includes(id);
  return (
    <li className={"tm-threat " + s + (missed ? " missed" : "")}>
      <div className="tm-threat-head">
        <span className="tm-tag">{t.letter}</span>
        <b>{t.title}</b>
        <span className={"pg-status" + (s === "mitigated" || s === "accepted" ? " done" : "")}>{missed ? "missed · " : ""}{STATUS_TEXT[s === "unfound" ? "open" : s]}</span>
      </div>
      <p className="tm-small">{t.story} <span className="muted">Found at {t.cells.map((x) => `${elementById(x.split(":")[0]).name} · ${x.split(":")[1]}`).join(" or ")}.</span></p>
      <PgChoice<string> label={`Control for: ${t.title}`} value={c?.id ?? ""} options={t.controls.map((o) => ({ value: o.id, label: o.label }))} onChange={choose} />
      {c && <p className={"tm-why " + c.effect}>{c.why}</p>}
    </li>
  );
}

/* ---------------- what the attacker still reaches ---------------- */

function Attacker({ st }: { st: State }) {
  const view = attacker(st);
  return (
    <ul className="tm-goals" aria-live="polite">
      {view.map((g) => {
        const live = g.routes.filter((r) => r.works);
        return (
          <li key={g.goal.id} className={g.reached ? (g.onlyAccepted ? "acc" : "hot") : "safe"}>
            <div className="tm-goal-head">
              <b>{g.goal.title}</b>
              <span className="tm-verdict">{!g.reached ? "blocked" : g.onlyAccepted ? "accepted risk" : `reached · ${live.length} route${live.length > 1 ? "s" : ""}`}</span>
            </div>
            <ul className="tm-routes">
              {g.routes.map((r) => (
                <li key={r.id} className={r.works ? "works" : "closed"}>
                  {r.works ? "▶ " : "✕ "}
                  {r.status === "unfound" && !st.finished ? <i>a route you have not found yet</i> : r.title}
                  {(r.status !== "unfound" || st.finished) && <span className="muted"> · {STATUS_TEXT[r.status]}</span>}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------------- the playground ---------------- */

type G = "0" | "1" | "3" | "6";

export default function ThreatModelPlayground() {
  const { state: st, dispatch, reduced } = useModel(step, init);
  const [guess, setGuess] = useState<G | null>(null);
  const sc = score(st);
  const f = featureListAttack();
  const ch = challenges(st);
  const reset = () => { setGuess(null); dispatch({ type: "reset" }); };
  const select = (id: string) => dispatch({ type: "select", id });
  const ask = (cell: string) => dispatch({ type: "ask", cell });
  const listed = st.finished ? [...st.found, ...THREATS.map((t) => t.id).filter((id) => !st.found.includes(id))] : st.found;

  return (
    <PgFrame title="Threat-model a password reset" onReset={reset}>
      <p className="tm-small">The feature: <b>forgot your password? We email you a reset link.</b> The team reviewed it with a feature list and called it secure.</p>

      <div className="tm-top">
        <div className="pg-req tm-list">
          <span className="label">The team&apos;s feature list</span>
          <ul>{FEATURE_LIST.map((x) => <li key={x.id}>✓ {x.label}</li>)}</ul>
          {!st.shipped
            ? <button className="pg-btn primary" onClick={() => dispatch({ type: "ship" })}>Ship it with this list ▶</button>
            : <p className="tm-shipped">Shipped with the list alone, the attacker reaches <b>{f.goalsReached} of {GOALS.length}</b> goals and has <b>{f.takeoverRoutes} ways</b> to take over an account.</p>}
        </div>
        <PgPredict<G>
          question="With only these three ticks, how many ways are there to take over someone else's account?"
          options={[{ value: "0", label: "None: the token covers it" }, { value: "1", label: "1" }, { value: "3", label: "3" }, { value: "6", label: "6" }]}
          value={guess} onChange={setGuess} revealed={st.shipped} answer="6"
          explain={<>Six. A guessable token, a link built from the Host header, tokens readable in the database, links that never expire, a token leaking in the Referer, and a mailbox the attacker already reads. Every tick on the list is true, and none of them answers these. Now find them yourself: click an element and ask its STRIDE questions.</>}
        />
      </div>

      <div className="tm-dfd" role="group" aria-label="Data-flow diagram of the password reset">
        <ZoneBox z="internet" st={st} select={select} />
        <Flow id="req" st={st} select={select} />
        <ZoneBox z="service" st={st} select={select} />
        <Flow id="mail" st={st} select={select} />
        <ZoneBox z="third" st={st} select={select} />
      </div>

      <Asker st={st} ask={ask} reduced={reduced} />

      <dl className="pg-stats">
        <div><dt>STRIDE questions asked</dt><dd>{sc.asked} of {sc.cells}</dd></div>
        <div><dt>Threats found</dt><dd>{sc.found} of {st.finished ? sc.total : "?"}</dd></div>
        <div><dt>Closed · accepted</dt><dd>{sc.mitigated} · {sc.accepted}</dd></div>
        <div className={sc.takeoverRoutes > 0 && !(sc.takeoverRoutes === 1 && st.chosen.inbox === "accept") ? "bad" : ""}><dt>Takeover routes open</dt><dd>{st.shipped ? sc.takeoverRoutes : "ship to see"}</dd></div>
      </dl>

      <div className="tm-cols">
        <section className="pg-side" aria-label="Threats">
          <header><h4>Threats</h4><span className="pg-status done">{sc.found} found</span></header>
          {listed.length === 0 ? <p className="pg-empty">No threats yet. The feature list found none either.</p> : (
            <ul className="tm-threats">{listed.map((id) => <ThreatCard key={id} id={id} st={st} choose={(c) => dispatch({ type: "choose", threat: id, control: c })} />)}</ul>
          )}
        </section>
        <section className="pg-side" aria-label="Attacker">
          <header><h4>Attacker</h4><span className="pg-status">{st.shipped ? `${sc.goalsReached} of ${GOALS.length} goals` : "not shipped"}</span></header>
          {st.shipped ? <Attacker st={st} /> : <p className="pg-empty">Ship the feature to see what an attacker can reach.</p>}
        </section>
      </div>

      <div className="pg-req">
        <span className="label">Challenges</span>
        <ul className="tm-goals-list">
          <li className={ch.shipped ? "done" : ""}>{ch.shipped ? "✓" : "○"} Predict, then ship with the feature list.</li>
          <li className={ch.firstThreat ? "done" : ""}>{ch.firstThreat ? "✓" : "○"} Find a threat the list missed.</li>
          <li className={ch.closeTakeover ? "done" : ""}>{ch.closeTakeover ? "✓" : "○"} Close every takeover route you can; accept the one you cannot.</li>
          <li className={ch.residualOnly ? "done" : ""}>{ch.residualOnly ? "✓" : "○"} Find all threats and leave only risk you accepted on purpose.</li>
        </ul>
        {!st.finished && <button className="pg-btn" onClick={() => dispatch({ type: "finish" })}>Finish the review: show what I missed</button>}
      </div>

      {(st.finished || ch.residualOnly) && (
        <div className="pg-result">
          <span className="label">What your review found</span>
          <p className="pg-takeaway">{summary(st)}</p>
        </div>
      )}

      <PgSources links={[
        { title: "Shostack's four questions and STRIDE per element", href: "https://shostack.org/resources/threat-modeling" },
        { title: "the Elevation of Privilege card game", href: "https://shostack.org/games/elevation-of-privilege" },
        { title: "OWASP's Forgot Password Cheat Sheet", href: "https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html" },
      ]} />

      <style>{`
        .tm-small { font-size: .86rem; margin: 0; }
        .tm-top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr); gap: 12px; align-items: start; }
        .tm-list ul { list-style: none; padding-left: 0 !important; font-size: .86rem; }
        .tm-list .pg-btn { justify-self: start; }
        .tm-shipped { font-size: .86rem; color: var(--pain); }
        .tm-dfd { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, .8fr) minmax(0, 1.3fr) minmax(0, .8fr) minmax(0, 1fr); gap: 0; align-items: stretch;
          background-image: linear-gradient(var(--grid) 1px, transparent 1px), linear-gradient(90deg, var(--grid) 1px, transparent 1px); background-size: 16px 16px; border: 1px solid var(--line); padding: 8px; }
        .tm-zone { border: 1px dashed var(--accent); padding: 6px; display: grid; gap: 6px; align-content: start; background: var(--bg); min-width: 0; }
        .tm-z-internet { border-color: var(--pain); }
        .tm-flowwrap { display: grid; gap: 4px; align-content: center; justify-items: stretch; padding: 0 4px; min-width: 0; position: relative; }
        .tm-boundary, .tm-cross { font-family: var(--f-code); font-size: .58rem; letter-spacing: .05em; text-transform: uppercase; color: var(--ink-2); text-align: center; }
        .tm-boundary { color: var(--accent); }
        .tm-el { display: grid; gap: 2px; text-align: left; padding: 6px; background: var(--surface); border: 1px solid var(--ink-2); color: var(--ink); font: inherit; cursor: pointer; min-width: 0; }
        .tm-el b { font-family: var(--f-code); font-size: .76rem; text-transform: uppercase; letter-spacing: .03em; }
        .tm-el.tm-process { border: 2px solid var(--accent); }
        .tm-el.tm-store { border-left: none; border-right: none; border-top: 2px solid var(--ink-2); border-bottom: 2px solid var(--ink-2); }
        .tm-el.tm-flow { border-style: dashed; text-align: center; }
        .tm-el.hot { box-shadow: inset 3px 0 0 var(--pain); }
        .tm-el[aria-pressed="true"] { background: var(--hl); outline: 2px solid var(--accent); outline-offset: 1px; }
        .tm-el:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
        .tm-kind { font-family: var(--f-code); font-size: .56rem; text-transform: uppercase; letter-spacing: .06em; color: var(--ink-2); }
        .tm-sub { font-size: .72rem; color: var(--ink-2); }
        .tm-count { font-family: var(--f-code); font-size: .62rem; color: var(--accent); }
        .tm-hint { margin: 0; }
        .tm-asker { display: grid; gap: 8px; border: 1px solid var(--line); background: var(--surface); padding: 8px; }
        .tm-letters { display: flex; flex-wrap: wrap; gap: 4px; }
        .tm-letter { font-size: .78rem; padding: 3px 8px; }
        .tm-letter.done { border-color: var(--good); }
        .tm-letter[aria-pressed="true"] { background: var(--hl); }
        .tm-letter:disabled { opacity: .4; text-decoration: line-through; }
        .tm-answer { border-left: 3px solid var(--line); padding: 4px 8px; display: grid; gap: 2px; font-size: .86rem; }
        .tm-answer p { margin: 0; }
        .tm-answer.threat { border-left-color: var(--pain); background: var(--pain-bg); }
        .tm-answer.baseline { border-left-color: var(--good); background: var(--good-bg); }
        .tm-answer.anim { animation: pg-hop .3s var(--ease) both; }
        .tm-q { font-family: var(--f-code); font-size: .72rem; color: var(--ink-2); }
        .tm-cols { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 12px; align-items: start; }
        .tm-threats, .tm-goals, .tm-routes, .tm-goals-list { list-style: none; padding-left: 0 !important; margin: 0; display: grid; gap: 6px; }
        .tm-threat { border: 1px solid var(--line); border-left: 3px solid var(--pain); padding: 6px; display: grid; gap: 4px; background: var(--surface); }
        .tm-threat.mitigated, .tm-threat.accepted { border-left-color: var(--good); }
        .tm-threat.missed { border-style: dashed; }
        .tm-threat-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; font-size: .84rem; }
        .tm-threat-head .pg-status { margin-left: auto; }
        .tm-tag { font-family: var(--f-code); font-size: .7rem; border: 1px solid var(--ink-2); padding: 0 4px; }
        .tm-threat .pg-choice { flex-wrap: wrap; }
        .tm-why { margin: 0; font-size: .8rem; }
        .tm-why.mitigate, .tm-why.accept { color: var(--good); }
        .tm-why.wrong, .tm-why.opens { color: var(--pain); }
        .tm-goals > li { border: 1px solid var(--line); border-left: 3px solid var(--good); padding: 6px; background: var(--surface); }
        .tm-goals > li.hot { border-left-color: var(--pain); }
        .tm-goals > li.acc { border-left-color: var(--accent); }
        .tm-goal-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; font-size: .84rem; }
        .tm-verdict { font-family: var(--f-code); font-size: .62rem; text-transform: uppercase; letter-spacing: .05em; }
        .tm-goals > li.hot .tm-verdict { color: var(--pain); }
        .tm-goals > li.safe .tm-verdict { color: var(--good); }
        .tm-routes { gap: 2px; margin-top: 4px; font-size: .76rem; }
        .tm-routes li.works { color: var(--pain); }
        .tm-routes li.closed { color: var(--ink-2); text-decoration: line-through; }
        .tm-goals-list li.done { color: var(--good); }
        .pg-req > .pg-btn { justify-self: start; }
        @media (max-width: 760px) {
          .tm-top, .tm-cols { grid-template-columns: minmax(0, 1fr); }
          .tm-dfd { grid-template-columns: minmax(0, 1fr); gap: 0; }
          .tm-flowwrap { padding: 4px 16px; }
          .tm-flowwrap::before { content: "↓"; text-align: center; color: var(--ink-2); }
        }
        @media (prefers-reduced-motion: reduce) { .tm-answer.anim { animation: none; } }
      `}</style>
    </PgFrame>
  );
}
