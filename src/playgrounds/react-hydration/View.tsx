"use client";
import { Suspense, useEffect, useRef, useState, type MouseEvent } from "react";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { AT, DATE, GOALS, MENU, PREDICT_ANSWER, SERVER_TIME, ZONES, init, revealed, step, timeIn, type DateFix, type MenuFix, type Predict, type Setup, type Zone } from "./model";

/** Where the page is rendered: on the pretended server, or in the browser. */
interface Env { server: boolean; zone: string }

function OrderTime({ env, fix }: { env: Env; fix: DateFix }) {
  const [local, setLocal] = useState<string>();
  useEffect(() => { if (fix === "after") setLocal(timeIn(env.zone)); }, [env.zone, fix]);
  const text = fix === "after" ? local ?? `${timeIn("UTC")} UTC` : timeIn(env.zone);
  return <time dateTime={AT} data-part="date" suppressHydrationWarning={fix === "silent"}>{text}</time>;
}
function Menu({ env, fix }: { env: Env; fix: MenuFix }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => { if (fix === "after") setUnread(3); }, [fix]);
  // The number of unread messages is saved in the browser. The server cannot know it.
  const count = fix === "raw" ? (env.server ? 0 : 3) : unread;
  return <p className="rhy-menu">Messages{count > 0 && <b>{count} new</b>}</p>;
}
function OrderPage({ env, setup, onPay }: { env: Env; setup: Setup; onPay?: () => void }) {
  const time = <OrderTime env={env} fix={setup.date} />;
  return (
    <div data-part="page">
      <Menu env={env} fix={setup.menu} />
      <h4>Order 4821</h4>
      <p>Ordered on {setup.boundary ? <Suspense fallback={null}>{time}</Suspense> : time}</p>
      <label>Note for the courier<input name="note" placeholder="type before the JavaScript arrives" /></label>
      <button className="pg-btn" onClick={onPay}>Pay now</button>
    </div>
  );
}

export default function HydrationPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const box = useRef<HTMLDivElement>(null);
  const root = useRef<{ unmount: () => void } | null>(null);
  const [busy, setBusy] = useState(false);

  function clear() {
    root.current?.unmount();
    root.current = null;
    if (box.current) box.current.innerHTML = "";
  }
  useEffect(() => () => { const r = root.current; if (r) setTimeout(() => r.unmount()); }, []);
  const set = (value: Partial<Setup>) => { clear(); dispatch({ type: "setup", value }); };

  async function open() {
    setBusy(true);
    const { renderToString } = await import("react-dom/server.browser");
    clear();
    box.current!.innerHTML = renderToString(<OrderPage env={{ server: true, zone: "UTC" }} setup={s.setup} />, { identifierPrefix: "demo-" });
    dispatch({ type: "open" });
    setBusy(false);
  }
  async function hydrate() {
    setBusy(true);
    const { hydrateRoot } = await import("react-dom/client");
    const el = box.current!, part = (p: string) => el.querySelector(`[data-part="${p}"]`);
    const old = { date: part("date"), page: part("page") }, note = () => el.querySelector("input")?.value ?? "";
    const noteBefore = note();
    let errors = 0;
    root.current = hydrateRoot(el, <OrderPage env={{ server: false, zone: s.setup.zone }} setup={s.setup} onPay={() => dispatch({ type: "pay" })} />,
      { identifierPrefix: "demo-", onRecoverableError: () => { errors++; } });
    setTimeout(() => {
      dispatch({ type: "live", result: { errors, noteBefore, noteAfter: note(), time: part("date")?.textContent ?? "", kept: { date: !!old.date?.isConnected, page: !!old.page?.isConnected } } });
      setBusy(false);
    }, 200);
  }
  const click = (e: MouseEvent) => { if (s.phase === "html" && (e.target as Element).closest("button")) dispatch({ type: "dead" }); };

  const r = s.result, right = r !== null && r.time === timeIn(s.setup.zone);
  return (
    <PgFrame title="Wake up the page" onReset={() => { clear(); dispatch({ type: "reset" }); }}>
      <style>{CSS}</style>
      <div className="pg-req">
        <span className="label">The setup</span>
        <p>This runs the real <code>renderToString</code> and <code>hydrateRoot</code>. The server is simulated: its HTML is made in this page, with the clock set to UTC. You choose where the reader lives.</p>
        <p className="pg-rule"><b>Open the page, type a note, press Pay now, and only then let the JavaScript arrive.</b></p>
      </div>

      <PgPredict<Predict>
        question="The server wrote the order time in UTC. The browser is in Kolkata and renders the local time. What does React do with the page?"
        options={[{ value: "patch", label: "Corrects the time" }, { value: "rebuild", label: "Throws the HTML away and builds it again" }, { value: "nothing", label: "Keeps the time of the server" }]}
        value={s.predict} onChange={(value) => dispatch({ type: "predict", value })}
        revealed={revealed(s)} answer={PREDICT_ANSWER}
        explain={<>One different text is enough. Without a boundary around it, the whole page is built again, with everything that was typed into it.</>}
      />

      <div className="rhy-set">
        <div><span className="label">The reader lives in</span><PgChoice<Zone> label="Time zone" value={s.setup.zone} onChange={(zone) => set({ zone })} options={(Object.keys(ZONES) as Zone[]).map((z) => ({ value: z, label: ZONES[z] }))} /></div>
        <div><span className="label">Order time</span><PgChoice<DateFix> label="Order time" value={s.setup.date} onChange={(date) => set({ date })} options={(Object.keys(DATE) as DateFix[]).map((d) => ({ value: d, label: DATE[d] }))} /></div>
        <div><span className="label">Unread messages, saved in the browser</span><PgChoice<MenuFix> label="Unread messages" value={s.setup.menu} onChange={(menu) => set({ menu })} options={(Object.keys(MENU) as MenuFix[]).map((m) => ({ value: m, label: MENU[m] }))} /></div>
        <label className="rhy-check"><input type="checkbox" checked={s.setup.boundary} onChange={(e) => set({ boundary: e.target.checked })} /> A Suspense boundary around the time</label>
      </div>

      <div className="pg-actions">
        <PgButton primary={s.phase !== "html"} disabled={busy} onClick={open}>1. Open the page</PgButton>
        <PgButton primary={s.phase === "html"} disabled={busy || s.phase !== "html"} onClick={hydrate}>2. The JavaScript arrives</PgButton>
      </div>

      <div className="pg-sides">
        <div className={`pg-side rhy-page rhy-${s.phase}`}>
          <span className="label">{s.phase === "none" ? "Nothing loaded" : s.phase === "html" ? "HTML from the server, no React yet" : "React has taken over"}</span>
          <div ref={box} onClickCapture={click} />
          {s.phase === "html" && s.deadClicks > 0 && <p className="rhy-dead" aria-live="polite">You pressed {s.deadClicks} {s.deadClicks === 1 ? "time" : "times"}. Nobody is listening yet.</p>}
          {s.pays > 0 && <p aria-live="polite">Pay now works: {s.pays} {s.pays === 1 ? "press" : "presses"}.</p>}
        </div>
        <div className="pg-side"><span className="label">The two renders</span>
          <dl className="rhy-two">
            <div><dt>Server wrote</dt><dd>{SERVER_TIME()}{s.setup.date === "after" ? " UTC" : ""}</dd></div>
            <div><dt>First render in the browser</dt><dd>{s.setup.date === "after" ? `${SERVER_TIME()} UTC` : timeIn(s.setup.zone)}</dd></div>
            <div><dt>On the screen now</dt><dd className={r && !right ? "bad" : ""}>{r ? r.time : "not loaded"}</dd></div>
            <div><dt>Right for the reader</dt><dd>{timeIn(s.setup.zone)}</dd></div>
          </dl>
          <p className="rhy-say" aria-live="polite">{!r ? "" : r.errors === 0 ? `React found what it expected and kept the elements.${right ? "" : " The time is wrong, and nobody was told."}`
            : r.kept.page ? "React found a difference inside the boundary and built only that part again." : "React found a difference and built the whole page again."}{r && r.noteBefore ? (r.noteAfter === r.noteBefore ? " Your note is still there." : " Your note is gone.") : ""}</p></div>
      </div>

      <dl className="pg-stats">
        <div className={r && r.errors ? "bad" : ""}><dt>Errors React repaired</dt><dd>{r ? r.errors : 0}</dd></div>
        <div className={r && !r.kept.page ? "bad" : ""}><dt>HTML kept</dt><dd>{!r ? "not yet" : r.kept.page ? (r.kept.date ? "all" : "all but the time") : "none"}</dd></div>
        <div className={r && r.noteBefore !== r.noteAfter ? "bad" : ""}><dt>Your note</dt><dd>{!r ? "not yet" : !r.noteBefore ? "none typed" : r.noteAfter === r.noteBefore ? "kept" : "lost"}</dd></div>
        <div><dt>Presses without effect</dt><dd>{s.deadClicks}</dd></div>
      </dl>

      <div className="pg-result">
        <span className="label">What you know so far</span>
        <p>{!r ? `You opened the page ${s.visits} ${s.visits === 1 ? "time" : "times"}.` : `For a reader in ${s.setup.zone}, React repaired ${r.errors} ${r.errors === 1 ? "error" : "errors"} and showed ${r.time}. ${r.deadClicks} of your presses came too early.`}</p>
        <p className="pg-takeaway">{s.setup.date === "silent" && r ? "Silencing removes the message and keeps the text of the server. The reader now sees a wrong time."
          : s.setup.zone === "UTC" && r && r.errors === 0 && s.setup.date === "raw" ? "Server and browser are in the same zone, so both renders agree. This is how the bug passes on a developer's machine."
            : r && r.errors ? (s.setup.boundary && s.setup.menu === "after" ? "A boundary makes the damage small. The difference is still there." : "The page looked right before and looks right now. In between it was built twice, and what was typed is gone.")
              : r ? "First the same as the server, then what only the browser knows. Two renders that you planned instead of one that React has to repair."
                : "The HTML comes first and looks finished. It works only when the JavaScript has run."}</p>
      </div>

      <div className="rhy-todo">
        <span className="label">Challenges</span>
        <ul>{GOALS.map((g) => <li key={g.id} className={s.done.includes(g.id) ? "done" : ""}>{s.done.includes(g.id) ? "✓ " : "○ "}{g.text}</li>)}</ul>
      </div>

      <PgSources links={[
        { title: "hydrateRoot", href: "https://react.dev/reference/react-dom/client/hydrateRoot" },
        { title: "Rendering on the Web", href: "https://web.dev/articles/rendering-on-the-web" },
      ]} />
    </PgFrame>
  );
}

const CSS = `
.rhy-set { display: grid; gap: 10px; }
.rhy-set > div { display: grid; gap: 4px; justify-items: start; }
.rhy-check { font-size: .92rem; }
.rhy-check input { accent-color: var(--accent); margin-right: 5px; }
.rhy-page { min-height: 15em; }
.rhy-html { border-style: dashed; }
.rhy-live { border-color: var(--good); }
.rhy-page [data-part="page"] { display: grid; gap: 8px; justify-items: start; }
.rhy-page p { margin: 0; font-size: .95rem; }
.rhy-menu { display: flex; gap: 8px; color: var(--ink-2); }
.rhy-menu b { color: var(--accent); }
.rhy-page label { display: grid; gap: 3px; width: 100%; font-size: .88rem; color: var(--ink-2); }
.rhy-page input { width: 100%; min-width: 0; border: 1px solid var(--line); background: var(--surface); color: var(--ink); padding: 6px 8px; font: inherit; font-size: .95rem; }
.rhy-dead { color: var(--pain); }
.rhy-two { margin: 0; display: grid; gap: 6px; }
.rhy-two div { display: grid; gap: 1px; border-bottom: 1px solid var(--line); padding-bottom: 4px; }
.rhy-two dt { font-size: .78rem; color: var(--ink-2); }
.rhy-two dd { margin: 0; font-family: var(--f-code); font-size: .82rem; }
.rhy-two dd.bad { color: var(--pain); }
.rhy-say { margin: 0; font-size: .95rem; min-height: 3em; }
.rhy-todo ul { list-style: none; margin: 4px 0 0; padding: 0; display: grid; gap: 3px; font-size: .95rem; }
.rhy-todo li.done { color: var(--good); }
`;
