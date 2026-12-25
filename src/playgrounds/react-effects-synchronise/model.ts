// Purpose: after this, the reader can answer: "Does this belong into an effect at all? If it does,
// what must it clean up, and which values must it follow?"
//
// One insight: an effect is a pair of start and stop that follows certain values. Without the stop
// connections pile up. With a wrong list they belong to the wrong customer, or are opened for each
// letter.
//
// The View uses a real useEffect and reports each connection. predictRun() says what should happen,
// so the tests can check the rule that the lesson teaches.

export type Kind = "compute" | "event" | "effect";
export const KIND: Record<Kind, string> = { compute: "Calculate", event: "Event handler", effect: "Effect" };
export interface Task { id: string; text: string; kind: Kind; why: string }
export const TASKS: Task[] = [
  { id: "sum", text: "Show the sum of the items in the cart.", kind: "compute", why: "It follows from the cart. Work it out while rendering." },
  { id: "order", text: "Send the order when the button is pressed.", kind: "event", why: "It happens because the user pressed. In an effect it could be sent again when the page opens." },
  { id: "chat", text: "Stay connected to the chat that is on the screen.", kind: "effect", why: "The server is outside React and has to follow the screen." },
  { id: "filter", text: "Show only the orders that match the search.", kind: "compute", why: "It follows from the orders and the text. An effect would render the wrong list first." },
  { id: "copied", text: "Show \"copied\" after a click on Copy.", kind: "event", why: "The click is the reason. The handler copies and sets the state." },
  { id: "online", text: "Notice when the browser goes offline.", kind: "effect", why: "The browser reports it through events. Start listening, and stop when the component goes away." },
  { id: "parent", text: "Tell the parent when the user flips a switch.", kind: "event", why: "The handler that sets the switch can call the parent too. React then updates both in one render." },
  { id: "map", text: "Give a map widget the zoom level that is in state.", kind: "effect", why: "The widget is not made with React. Something has to pass the value on to it." },
];

export const CUSTOMERS = ["Amara", "Tomas", "Lena"] as const;
export type Customer = (typeof CUSTOMERS)[number];
export type Deps = "customer" | "none" | "missing";
export const DEPS: Record<Deps, string> = { customer: "[customer]", none: "[ ]", missing: "no list" };

/** What happens to the chat component: another customer, or a letter that makes it render. */
export type Happens = Customer | "letter";
/** Runs the rule of useEffect by hand, for the production build. */
export function predictRun(events: Happens[], cleanup: boolean, deps: Deps): { open: Customer[]; connects: number; shown: Customer } {
  let shown: Customer = "Amara", ranFor: Customer | null = null, connects = 0;
  let open: Customer[] = [];
  const render = () => {
    const run = ranFor === null || deps === "missing" || (deps === "customer" && ranFor !== shown);
    if (!run) return;
    if (cleanup) open = open.slice(0, -1);
    open = [...open, shown];
    ranFor = shown;
    connects++;
  };
  render();
  for (const e of events) {
    if (e === shown) continue; // setting the same state does not render
    if (e !== "letter") shown = e;
    render();
  }
  return { open, connects, shown };
}

export interface Connection { id: number; customer: Customer }
export interface Line { id: number; text: string; bad?: boolean }
export type Goal = "leak" | "stale" | "storm" | "right";
export const GOALS: { id: Goal; text: string }[] = [
  { id: "leak", text: "Have three connections open at the same time." },
  { id: "stale", text: "Show one customer while connected only to another." },
  { id: "storm", text: "Open five connections by typing." },
  { id: "right", text: "Visit all three customers and never have more than one connection." },
];
export type Predict = "one" | "three" | "none";
export const PREDICT_ANSWER: Predict = "three";

export interface State {
  answers: Record<string, Kind>;
  customer: Customer; cleanup: boolean; deps: Deps;
  open: Connection[]; most: number; connects: number; byTyping: number; visited: Customer[];
  log: Line[]; next: number; inbox: Customer[] | null;
  done: Goal[]; predict: Predict | null;
}
export type Action =
  | { type: "answer"; id: string; kind: Kind }
  | { type: "customer"; value: Customer }
  | { type: "cleanup"; value: boolean }
  | { type: "deps"; value: Deps }
  | { type: "opened"; id: number; customer: Customer; typing: boolean }
  | { type: "closed"; id: number }
  | { type: "write" }
  | { type: "predict"; value: Predict }
  | { type: "reset" };

const fresh = { open: [], most: 0, connects: 0, byTyping: 0, log: [], next: 1, inbox: null };
export const init = (): State => ({ answers: {}, customer: "Amara", cleanup: false, deps: "customer", ...fresh, visited: ["Amara"], done: [], predict: null });
export const revealed = (s: State) => s.done.includes("leak");
export const right = (s: State) => TASKS.filter((t) => s.answers[t.id] === t.kind).length;
/** The connections that belong to somebody who is not on the screen, or that are there twice. */
export const extra = (s: State) => s.open.length - (s.open.some((c) => c.customer === s.customer) ? 1 : 0);

const say = (s: State, text: string, bad = false): State => ({ ...s, log: [{ id: s.next, text, bad }, ...s.log].slice(0, 8), next: s.next + 1 });
function judge(s: State): State {
  const now: Goal[] = [];
  if (s.open.length >= 3) now.push("leak");
  if (s.open.length > 0 && !s.open.some((c) => c.customer === s.customer)) now.push("stale");
  if (s.byTyping >= 5) now.push("storm");
  if (s.visited.length === CUSTOMERS.length && s.cleanup && s.deps === "customer" && s.open.length === 1 && s.open[0].customer === s.customer) now.push("right");
  return now.every((g) => s.done.includes(g)) ? s : { ...s, done: [...new Set([...s.done, ...now])] };
}
/** Another version of the effect starts with a new component and an empty list of connections. */
const restart = (s: State): State => ({ ...s, ...fresh, visited: [s.customer] });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return revealed(s) ? s : { ...s, predict: a.value };
    case "answer": return { ...s, answers: { ...s.answers, [a.id]: a.kind } };
    case "cleanup": return a.value === s.cleanup ? s : restart({ ...s, cleanup: a.value });
    case "deps": return a.value === s.deps ? s : restart({ ...s, deps: a.value });
    case "customer": {
      if (a.value === s.customer) return s;
      const moved = say({ ...s, customer: a.value, inbox: null, visited: [...new Set([...s.visited, a.value])] }, `The screen shows ${a.value}`);
      // With an empty list no effect will run, so the result is known now.
      return s.deps === "none" ? judge(moved) : moved;
    }
    case "opened": {
      const open = [...s.open, { id: a.id, customer: a.customer }];
      return judge(say({ ...s, open, most: Math.max(s.most, open.length), connects: s.connects + 1, byTyping: s.byTyping + (a.typing ? 1 : 0), inbox: null }, `Connected to ${a.customer}`));
    }
    case "closed": {
      const gone = s.open.find((c) => c.id === a.id);
      return gone ? say({ ...s, open: s.open.filter((c) => c !== gone) }, `Closed the connection to ${gone.customer}`) : s;
    }
    case "write": return { ...s, inbox: s.open.map((c) => c.customer) };
  }
}
