"use client";
import { PgButton, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { CLUSTERS, CLUSTER_LISTS, TENANTS, TENANT_LISTS, ask, averages, init, step, wouldMove, type Side } from "./model";

const one = (n: number) => n.toFixed(2);

export default function StableAssignmentPlayground() {
  const { state: st, dispatch } = useModel(step, init);
  const run = st.asking ? ask(st.asking.side) : null;
  const pairs = st.asking ? [] : wouldMove(st.match), avg = averages(st.match);
  const names = (side: Side): [string[], string[]] => (side === "tenants" ? [TENANTS, CLUSTERS] : [CLUSTERS, TENANTS]);
  // While one side is asking, show who is held at this moment.
  const held: (number | null)[] = st.asking ? CLUSTERS.map(() => null) : [];
  if (run && st.asking) for (const q of run.questions.slice(0, st.asking.done)) if (q.answer !== "refuses") held[q.asked] = q.asker;
  const partner = (side: Side, i: number): number | null => {
    if (!st.asking) return side === "tenants" ? st.match[i] : st.match.indexOf(i);
    if (st.asking.side === side) { const x = held.indexOf(i); return x < 0 ? null : x; }
    return held[i];
  };
  const list = (side: Side) => {
    const [me, them] = names(side), lists = side === "tenants" ? TENANT_LISTS : CLUSTER_LISTS;
    return (
      <div>
        <span className="label">{side === "tenants" ? "What each tenant wants, best first" : "What each cluster wants, best first"}</span>
        <table className="msa-lists"><tbody>
          {me.map((name, i) => <tr key={name}><th scope="row">{name}</th>{lists[i].map((x) => <td key={x} className={partner(side, i) === x ? "got" : ""}>{them[x]}</td>)}</tr>)}
        </tbody></table>
      </div>
    );
  };
  return (
    <PgFrame title="Who would rather move?" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="Four tenants and four clusters each have a list of favourites. One side asks, and the other side keeps the best offer it has had so far. Does it matter which side asks?"
        options={[{ value: "same", label: "No, the lists decide" }, { value: "askers", label: "Yes, the side that asks does better" }, { value: "asked", label: "Yes, the side that is asked does better" }]}
        value={st.prediction}
        onChange={(value) => dispatch({ type: "predict", value })}
        revealed={st.revealed}
        answer="askers"
        explain="Whoever asks starts at the top of its list and goes down only when it must. Whoever is asked can only choose among those who come."
      />

      <div className="pg-card">
        <div className="msa-cols">{list("tenants")}{list("clusters")}</div>
        <p className="pg-note">The marked name is the partner {st.asking ? "for the moment" : "in this assignment"}.</p>

        {st.asking && run ? <>
          <span className="label">{st.asking.side === "tenants" ? "The tenants ask" : "The clusters ask"} · question {st.asking.done} of {run.questions.length}</span>
          <ol className="msa-log" aria-live="polite">
            {run.questions.slice(0, st.asking.done).map((q, i) => {
              const [a, b] = names(st.asking!.side);
              return <li key={i}><b>{a[q.asker]}</b> asks <b>{b[q.asked]}</b>, which {q.answer === "holds" ? "is free and holds the offer" : q.answer === "refuses" ? "has a better one and refuses" : `prefers it and lets ${a[q.dropped!]} go`}.</li>;
            })}
          </ol>
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "next" })}>{st.asking.done === run.questions.length ? "Make it final" : "Next question"}</PgButton>
            <PgButton onClick={() => dispatch({ type: "finish" })}>Go to the end</PgButton>
          </div>
        </> : <>
          <span className="label">Pairs that would both rather be together: {pairs.length}</span>
          {pairs.length === 0 ? <p className="msa-calm">Nobody can find a partner who also wants to change. This assignment stays as it is.</p> : (
            <ul className="msa-pairs">{pairs.map(([t, c]) => (
              <li key={`${t}-${c}`}><span><b>{TENANTS[t]}</b> prefers {CLUSTERS[c]} to {CLUSTERS[st.match[t]]}, and <b>{CLUSTERS[c]}</b> prefers {TENANTS[t]} to {TENANTS[st.match.indexOf(c)]}.</span>
                <PgButton onClick={() => dispatch({ type: "move", pair: [t, c] })}>Let them move</PgButton></li>
            ))}</ul>
          )}
          <div className="pg-actions">
            <PgButton primary onClick={() => dispatch({ type: "ask", side: "tenants" })}>Tenants ask</PgButton>
            <PgButton primary onClick={() => dispatch({ type: "ask", side: "clusters" })}>Clusters ask</PgButton>
            <PgButton onClick={() => dispatch({ type: "first" })}>First come, first served</PgButton>
          </div>
        </>}
      </div>

      <div className="pg-result" aria-live="polite">
        <span className="label">This assignment</span>
        {st.asking ? <p>Nothing is final yet. An offer that is held can still be dropped for a better one.</p> : <>
          <p>On average tenants got place {one(avg.tenants)} on their lists, and clusters place {one(avg.clusters)}. Place 1 is the best.{st.moves > 0 ? ` You allowed ${st.moves} move${st.moves === 1 ? "" : "s"} by hand.` : ""}</p>
          <p className="pg-takeaway">{st.seen.tenants && st.seen.clusters
            ? `When the tenants asked, they got place ${one(st.seen.tenants.tenants)}. When the clusters asked, the tenants got place ${one(st.seen.clusters.tenants)}. Both results are stable. Who asks is a decision about whose wishes count.`
            : pairs.length > 0 ? st.how === "hand" ? "One move made two happy and left two others to take what remained. Now another pair wants to change." : "Every tenant took the best free place, and still two parties have a reason to go around you."
            : st.how === "tenants" || st.how === "clusters" ? "Nobody has a reason to change. Now let the other side ask and compare the places."
            : "You got there by hand. The rule with questions gets there every time, without going in circles."}</p>
        </>}
      </div>

      <PgSources links={[
        { title: "Numberphile, Stable Marriage Problem", href: "https://www.youtube.com/watch?v=Qcv1IqHWAzg" },
        { title: "Nobel Prize 2012, Stable matching: theory, evidence, and practical design", href: "https://www.nobelprize.org/prizes/economic-sciences/2012/popular-information/" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.msa-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 12px; }
.msa-lists { width: 100%; border-collapse: collapse; font-family: var(--f-code); font-size: .76rem; margin-top: 4px; }
.msa-lists th, .msa-lists td { border: 1px solid var(--line); padding: 5px 4px; text-align: center; font-weight: 400; }
.msa-lists th { text-align: left; font-weight: 600; }
.msa-lists .got { background: var(--accent); color: var(--accent-ink); }
.msa-log { margin: 6px 0; padding-left: 1.6em; font-size: .88rem; }
.msa-pairs { list-style: none; margin: 6px 0; padding: 0; display: grid; gap: 8px; }
.msa-pairs li { border: 1.5px solid var(--pain); background: var(--pain-bg); padding: 8px 10px; margin: 0; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; font-size: .88rem; }
.msa-pairs span { flex: 1 1 200px; }
.msa-calm { border: 1.5px solid var(--good); padding: 8px 10px; margin: 6px 0; font-size: .9rem; }
`;
