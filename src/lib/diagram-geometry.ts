// Pure geometry for the lesson diagrams: how an arrow travels between two boxes without
// passing behind a third one, and how large a label may be.
export interface Box { x: number; y: number; w: number; h: number }
export type Route = "right" | "left" | "down" | "up";
export type Point = [number, number];
/** How an arrow travels. Decided once from the finished layout, then applied to every animation frame. */
export type Plan =
  /** straight, attached at a fraction of each side */
  | { kind: "line"; route: Route; fa: number; fb: number }
  /** out of a, along a free lane, into b. "x": the lane is horizontal, at that y; "y": vertical, at that x. */
  | { kind: "lane"; axis: "x" | "y"; at: number }
  /** vertically through a gap between two columns at x, then across, just before b */
  | { kind: "jog"; route: "down" | "up"; x: number };

const MIN_GAP = 6;
/** space left between the arrow tip and the box it points to */
const TIP = 3;
const LANE_GAP = 11;

const inside = (outer: Box, b: Box) =>
  outer.x <= b.x && outer.y <= b.y && outer.x + outer.w >= b.x + b.w && outer.y + outer.h >= b.y + b.h;

/** The sides an arrow should join. */
export function routeOf(a: Box, b: Box): Route {
  if (b.x - (a.x + a.w) >= MIN_GAP) return "right";
  if (a.x - (b.x + b.w) >= MIN_GAP) return "left";
  if (b.y >= a.y + a.h) return "down";
  if (a.y >= b.y + b.h) return "up";
  return "right"; // one box inside the other: nothing better to offer
}

function pointsOf(a: Box, b: Box, plan: Plan): Point[] {
  if (plan.kind === "lane") {
    const at = plan.at;
    if (plan.axis === "x") {
      const ax = a.x + a.w / 2, bx = b.x + b.w / 2;
      return [
        [ax, at < a.y ? a.y : a.y + a.h], [ax, at],
        [bx, at], [bx, at < b.y ? b.y - TIP : b.y + b.h + TIP],
      ];
    }
    const ay = a.y + a.h / 2, by = b.y + b.h / 2;
    return [
      [at < a.x ? a.x : a.x + a.w, ay], [at, ay],
      [at, by], [at < b.x ? b.x - TIP : b.x + b.w + TIP, by],
    ];
  }
  if (plan.kind === "jog") {
    const down = plan.route === "down", bx = b.x + b.w / 2;
    const edge = down ? b.y : b.y + b.h, turn = down ? edge - LANE_GAP - 4 : edge + LANE_GAP + 4;
    return [[plan.x, down ? a.y + a.h : a.y], [plan.x, turn], [bx, turn], [bx, down ? edge - TIP : edge + TIP]];
  }
  const { route, fa, fb } = plan;
  if (route === "right" || route === "left") {
    return [
      [route === "right" ? a.x + a.w : a.x, a.y + a.h * fa],
      [route === "right" ? b.x - TIP : b.x + b.w + TIP, b.y + b.h * fb],
    ];
  }
  const lo = Math.max(a.x, b.x), hi = Math.min(a.x + a.w, b.x + b.w);
  const x = lo + (hi - lo) * fa;
  return [[x, route === "down" ? a.y + a.h : a.y], [x, route === "down" ? b.y - TIP : b.y + b.h + TIP]];
}

/** Does the segment p-q pass through the box (a slim margin at its border is allowed)? */
export function crosses(p: Point, q: Point, b: Box, margin = 2): boolean {
  let t0 = 0, t1 = 1;
  const dx = q[0] - p[0], dy = q[1] - p[1];
  for (const [d, lo, hi, s] of [
    [dx, b.x + margin, b.x + b.w - margin, p[0]],
    [dy, b.y + margin, b.y + b.h - margin, p[1]],
  ]) {
    if (d === 0) { if (s <= lo || s >= hi) return false; continue; }
    const u = (lo - s) / d, v = (hi - s) / d;
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
    if (t0 >= t1) return false;
  }
  return true;
}

const free = (pts: Point[], obstacles: Box[]) =>
  pts.every((p, i) => i === 0 || !obstacles.some((o) => crosses(pts[i - 1], p, o)));

/** `others` are all the other boxes; `paired` means a second arrow runs from b to a; `taken` are the ends of arrows already drawn. */
export function planEdge(a: Box, b: Box, others: Box[], size: { width: number; height: number }, paired = false, taken: Point[] = []): Plan {
  const obstacles = others.filter((o) => !inside(o, a) && !inside(o, b) && !inside(a, o) && !inside(b, o));
  const route = routeOf(a, b);
  const home = paired ? (route === "right" || route === "down" ? 0.32 : 0.68) : 0.5;
  const first: Plan = { kind: "line", route, fa: home, fb: home };
  if (inside(a, b) || inside(b, a) || free(pointsOf(a, b, first), obstacles)) return first;

  // the straight arrow is blocked: move its ends, nearest to the middle first
  const steps = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0.9];
  const straight = steps.flatMap((fa) => steps.map((fb) => ({ fa, fb })))
    .sort((p, q) => Math.abs(p.fa - 0.5) + Math.abs(p.fb - 0.5) - Math.abs(q.fa - 0.5) - Math.abs(q.fb - 0.5));
  for (const f of straight) {
    const plan: Plan = { kind: "line", route, ...f };
    if (free(pointsOf(a, b, plan), obstacles)) return plan;
  }

  // the gaps between columns that a can reach
  if (route === "down" || route === "up") {
    const mid = b.x + b.w / 2;
    const gaps = obstacles.flatMap((o) => [o.x - 9, o.x + o.w + 9]).filter((x) => x > a.x + 4 && x < a.x + a.w - 4)
      .sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid));
    for (const x of gaps) {
      const plan: Plan = { kind: "jog", route, x };
      if (free(pointsOf(a, b, plan), obstacles)) return plan;
    }
  }

  // still blocked: go around, along the shortest free lane beside a box
  const all = [a, b, ...obstacles];
  const lanes: Plan[] = [
    ...all.flatMap((o) => [o.y - LANE_GAP, o.y + o.h + LANE_GAP]).filter((y) => y >= 4 && y <= size.height - 4).map((at): Plan => ({ kind: "lane", axis: "x", at })),
    ...all.flatMap((o) => [o.x - LANE_GAP, o.x + o.w + LANE_GAP]).filter((x) => x >= 4 && x <= size.width - 4).map((at): Plan => ({ kind: "lane", axis: "y", at })),
  ];
  const length = (pts: Point[]) => pts.reduce((s, p, i) => (i ? s + Math.abs(p[0] - pts[i - 1][0]) + Math.abs(p[1] - pts[i - 1][1]) : 0), 0);
  const outside = (at: number, lo: number, len: number) => at <= lo - MIN_GAP || at >= lo + len + MIN_GAP;
  // two arrows ending on one spot read as one arrow with two heads
  const crowded = (pts: Point[]) => [pts[0], pts[3]].filter((p) => taken.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 10)).length * 90;
  const usable = lanes
    .filter((p) => p.kind === "lane" && (p.axis === "x" ? outside(p.at, a.y, a.h) && outside(p.at, b.y, b.h) : outside(p.at, a.x, a.w) && outside(p.at, b.x, b.w)))
    .map((plan) => ({ plan, pts: pointsOf(a, b, plan) }))
    .filter(({ pts }) => free(pts, [...obstacles, a, b]))
    .sort((p, q) => length(p.pts) + crowded(p.pts) - length(q.pts) - crowded(q.pts));
  return usable[0]?.plan ?? first;
}

/** The arrow for one frame. */
export const drawEdge = (a: Box, b: Box, plan: Plan): Point[] => pointsOf(a, b, plan);

export interface EdgeIn { from: string; to: string; /** one text, or one per language */ label?: string | Partial<Record<string, string>>; kind?: string }
export interface Label { x: number; y: number; /** how many boxes or labels it still covers */ hits: number }
export interface Layout { plans: Record<string, Plan>; labels: Record<string, Label> }

/** the longest text a label can show, so that its place has room for every language */
const widest = (l: EdgeIn["label"]) => (typeof l === "string" ? l : Object.values(l ?? {}).reduce<string>((a, b) => (b && b.length > a.length ? b : a), ""));
const keyOf = (e: EdgeIn) => `${e.from}>${e.to}`;
const overlap = (p: Box, q: Box) => p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
/** the space a label takes when its text is centred on x with its baseline at y */
const labelBox = (text: string, x: number, y: number): Box => ({ x: x - (text.length * CHAR.edge) / 2, y: y - 8, w: text.length * CHAR.edge, h: 10 });

/** Plans every arrow of a finished layout, then finds each label a place where it can be read. */
export function layoutEdges(boxes: Record<string, Box>, edges: EdgeIn[], size: { width: number; height: number }): Layout {
  const calls = edges.filter((e) => e.kind !== "implements");
  const plans: Record<string, Plan> = {};
  const drawn: { key: string; points: Point[] }[] = [];
  const othersOf = (e: EdgeIn) => Object.keys(boxes).filter((id) => id !== e.from && id !== e.to).map((id) => boxes[id]);
  const plan = (e: EdgeIn, taken: Point[]) =>
    planEdge(boxes[e.from], boxes[e.to], othersOf(e), size, calls.some((o) => o.from === e.to && o.to === e.from), taken);
  // detours last, so they can keep away from the ends of the direct arrows
  const direct = calls.filter((e) => plan(e, []).kind === "line");
  for (const e of [...direct, ...calls.filter((e) => !direct.includes(e))]) {
    const key = keyOf(e);
    plans[key] = plan(e, drawn.flatMap((d) => [d.points[0], d.points[d.points.length - 1]]));
    drawn.push({ key, points: pointsOf(boxes[e.from], boxes[e.to], plans[key]) });
  }

  // a box that holds other boxes is a frame: a label may stand inside it
  const all = Object.values(boxes);
  const solid = all.filter((b) => !all.some((o) => o !== b && inside(b, o)));
  const labels: Record<string, Label> = {};
  const placed: Box[] = [];
  for (const e of calls) {
    if (!e.label) continue;
    const key = keyOf(e), text = widest(e.label), half = (text.length * CHAR.edge) / 2;
    const { points } = drawn.find((d) => d.key === key)!;
    const a = boxes[e.from], b = boxes[e.to];
    const spots: Point[] = [];
    for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) {
      for (let i = 1; i < points.length; i++) {
        const [p, q] = [points[i - 1], points[i]];
        const x = p[0] + (q[0] - p[0]) * f, y = p[1] + (q[1] - p[1]) * f;
        if (Math.abs(q[0] - p[0]) < 1) spots.push([x + 7 + half, y + 3], [x - 7 - half, y + 3]);
        else spots.push([x, y - 8], [x, y + 14]);
      }
    }
    // no room beside the arrow: just above or below the two boxes, over the gap
    const mx = (points[0][0] + points[points.length - 1][0]) / 2;
    spots.push([mx, Math.min(a.y, b.y) - 5], [mx, Math.max(a.y + a.h, b.y + b.h) + 12]);

    const longest = points.length === 2 ? [points[0], points[1]] : [points[1], points[2]];
    const home: Point = [(longest[0][0] + longest[1][0]) / 2, (longest[0][1] + longest[1][1]) / 2 - 3];
    let best: { spot: Point; cost: number; hits: number } | null = null;
    for (const spot of spots) {
      const r = labelBox(text, spot[0], spot[1]);
      const out = r.x < 2 || r.y < 2 || r.x + r.w > size.width - 2 || r.y + r.h > size.height - 2;
      const hits = solid.filter((o) => overlap(r, o)).length + placed.filter((o) => overlap(r, o)).length + (out ? 1 : 0);
      const struck = drawn.filter((d) => d.points.some((p, i) => i > 0 && crosses(d.points[i - 1], p, r, 1))).length;
      const cost = hits * 1000 + struck * 40 + Math.hypot(spot[0] - home[0], spot[1] - home[1]);
      if (!best || cost < best.cost) best = { spot, cost, hits };
    }
    labels[key] = { x: best!.spot[0], y: best!.spot[1], hits: best!.hits };
    placed.push(labelBox(text, best!.spot[0], best!.spot[1]));
  }
  return { plans, labels };
}

/** Width of one character, measured in the diagram font at its normal size. */
export const CHAR = { title: 8.05, concreteTitle: 7.03, sub: 6.5, edge: 6.6 };
const PAD = 5;
const MIN_SCALE = 0.72;

/** How much to shrink a label so it stays inside a box of width w; 1 when it already fits. */
export function fitScale(text: string, charWidth: number, w: number): number {
  const width = text.length * charWidth;
  if (width <= w - 2 * PAD || width === 0) return 1;
  return Math.max(MIN_SCALE, (w - 2 * PAD) / width);
}
