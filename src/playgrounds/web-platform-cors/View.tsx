"use client";
import { PgButton, PgChoice, PgFrame, PgPredict, PgSources, useModel } from "../kit";
import { ORIGIN, init, send, simple, step, wire, type Allow, type Body, type From, type Method } from "./model";

const yes = (b: boolean) => (b ? "yes" : "no");

export default function CorsPlayground() {
  const { state: s, dispatch } = useModel(step, init);
  const { req, pol, last } = s;
  const r = last?.result;
  const current = send(req, pol);
  const stale = last !== null && (last.req !== req || last.pol !== pol);

  return (
    <PgFrame title="Who asks, who runs, who reads" onReset={() => dispatch({ type: "reset" })}>
      <style>{CSS}</style>
      <PgPredict
        question="A page at app.shop.test sends a form POST with the login cookie to api.shop.test, to place an order. The server sends no CORS headers at all. What happens?"
        options={[{ value: "nothing", label: "The browser does not send it" }, { value: "refused", label: "The server refuses it" }, { value: "made", label: "The order is placed, and the page gets an error" }]}
        value={s.prediction} onChange={(value) => dispatch({ type: "predict", value })} revealed={s.sent > 0} answer="made"
        explain="The browser finds out about the missing header when the reply arrives. By then the order exists."
      />
      <div className="pg-sides">
        <div className="pg-side">
          <header><h4>The request</h4><span className="pg-status">{req.from === "script" ? "no browser" : simple(req) ? "simple" : "asks first"}</span></header>
          <PgChoice<From> label="Who sends it" value={req.from} options={[{ value: "app", label: "your page" }, { value: "other", label: "an unknown site" }, { value: "script", label: "a script, no browser" }]} onChange={(from) => dispatch({ type: "req", change: { from } })} />
          <PgChoice<Method> label="Method" value={req.method} options={[{ value: "GET", label: "GET" }, { value: "POST", label: "POST" }, { value: "PUT", label: "PUT" }]} onChange={(method) => dispatch({ type: "req", change: { method } })} />
          {req.method !== "GET" && <PgChoice<Body> label="Body" value={req.body} options={[{ value: "form", label: "form body" }, { value: "json", label: "JSON body" }]} onChange={(body) => dispatch({ type: "req", change: { body } })} />}
          <label className="wco-check"><input type="checkbox" checked={req.cookies} onChange={() => dispatch({ type: "req", change: { cookies: !req.cookies } })} /> with the customer&apos;s login cookie</label>
        </div>
        <div className="pg-side">
          <header><h4>The server</h4></header>
          <PgChoice<Allow> label="Allowed origins" value={pol.allow} options={[{ value: "none", label: "no CORS headers" }, { value: "star", label: "everybody: *" }, { value: "echo", label: "whoever asks" }, { value: "list", label: "a list: app.shop.test" }]} onChange={(allow) => dispatch({ type: "pol", change: { allow } })} />
          <label className="wco-check"><input type="checkbox" checked={pol.credentials} onChange={() => dispatch({ type: "pol", change: { credentials: !pol.credentials } })} /> allow credentials</label>
          <label className="wco-check"><input type="checkbox" checked={pol.loginFirst} onChange={() => dispatch({ type: "pol", change: { loginFirst: !pol.loginFirst } })} /> check the login before CORS</label>
          <p className="pg-note">The handler always checks the login.</p>
        </div>
      </div>
      <div className="pg-actions"><PgButton primary onClick={() => dispatch({ type: "send" })}>Send the request</PgButton></div>

      {r && last && (
        <div className={"pg-card" + (stale ? " wco-stale" : "")} aria-live="polite">
          <span className="label">{last.req.method} from {ORIGIN[last.req.from] || "a script"}{stale ? " · before your last change" : ""}</span>
          <dl className="pg-stats">
            <div><dt>Browser asked first</dt><dd>{last.req.from === "script" ? "no browser" : r.preflight === "none" ? "no" : r.preflight === "ok" ? "yes, allowed" : "yes, refused"}</dd></div>
            <div className={r.ran && !r.read ? "bad" : ""}><dt>Handler ran</dt><dd>{yes(r.ran)}{r.ran && !r.login ? ", no login" : ""}</dd></div>
            <div className={last.req.from === "other" && r.read && r.login ? "bad" : ""}><dt>Sender could read the reply</dt><dd>{yes(r.read)}</dd></div>
          </dl>
          <p className="pg-explain">{r.why}{r.ran && !r.login && " There was no login, so the handler answered with 401 and changed nothing."}{last.req.from === "other" && r.read && r.login && " This was the customer's own data, on a site you do not know."}</p>
          <pre className="wco-wire" tabIndex={0} aria-label="What went over the network"><code>{wire(last.req, last.pol, r).join("\n")}</code></pre>
        </div>
      )}

      {s.sent >= 2 && (
        <div className="pg-result">
          <span className="label">Your {s.sent} requests</span>
          <dl className="pg-stats">
            <div className={s.hidden ? "bad" : ""}><dt>Changed something, page saw an error</dt><dd>{s.hidden}</dd></div>
            <div><dt>Stopped before they were sent</dt><dd>{s.stopped}</dd></div>
            <div className={s.leaked ? "bad" : ""}><dt>Unknown site read an account</dt><dd>{yes(s.leaked)}</dd></div>
          </dl>
          <p className="pg-takeaway">{s.leaked && s.script
            ? "CORS decides who may read, and only in a browser. Name your own origins, and let the handler decide what each request may do."
            : !s.leaked ? "Try to let the unknown site read the customer's data. Which two settings does it take?" : "Now send the same request from a script and look for a setting that stops it."}</p>
          {current.read && req.from === "app" && req.cookies && pol.allow === "list" && <p>With the list and credentials, your page can read replies. Switch to the unknown site to see the difference.</p>}
        </div>
      )}
      <PgSources links={[
        { title: "MDN, Cross-Origin Resource Sharing", href: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/CORS" },
        { title: "WHATWG, Fetch standard: CORS protocol", href: "https://fetch.spec.whatwg.org/#http-cors-protocol" },
      ]} />
      <p className="pg-note">A small simulation. It assumes a login cookie with SameSite=None and a browser that sends cookies to other sites, so that you see CORS alone. SameSite and the browser&apos;s cookie rules often stop the unknown site earlier.</p>
    </PgFrame>
  );
}

const CSS = `
.wco-check { display: flex; gap: 9px; align-items: center; font-size: .92rem; min-height: 32px; cursor: pointer; }
.wco-check input { accent-color: var(--accent); }
.wco-wire { margin: 0; overflow-x: auto; background: var(--surface); border: 1px solid var(--line); padding: 8px 10px; line-height: 1.5; }
.wco-wire code { background: none; padding: 0; font-size: .7rem; }
.wco-stale { opacity: .7; }
`;
