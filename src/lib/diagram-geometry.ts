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
export interface Drawn { points: Point[]; lx: number; ly: number; anchor: "start" | "middle" | "end" }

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

/** `others` are all the other boxes; `paired` means a second arrow runs from b to a. */
export function planEdge(a: Box, b: Box, others: Box[], size: { width: number; height: number }, paired = false): Plan {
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
  const usable = lanes
    .filter((p) => p.kind === "lane" && (p.axis === "x" ? outside(p.at, a.y, a.h) && outside(p.at, b.y, b.h) : outside(p.at, a.x, a.w) && outside(p.at, b.x, b.w)))
    .map((plan) => ({ plan, pts: pointsOf(a, b, plan) }))
    .filter(({ pts }) => free(pts, [...obstacles, a, b]))
    .sort((p, q) => length(p.pts) - length(q.pts));
  return usable[0]?.plan ?? first;
}

/** The arrow for one frame, and where its label goes. */
export function drawEdge(a: Box, b: Box, plan: Plan, label = "", width = Infinity): Drawn {
  const points = pointsOf(a, b, plan);
  const [p, q] = plan.kind === "lane" ? [points[1], points[2]] : [points[0], points[1]];
  const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
  const vertical = plan.kind === "lane" ? plan.axis === "y" : plan.route === "down" || plan.route === "up"; // a jog starts vertically
  if (!vertical) {
    const below = plan.kind === "line" && plan.route === "left" && plan.fa > 0.5;
    return { points, lx: mx, ly: my + (below ? 14 : -8), anchor: "middle" };
  }
  const fits = mx + 7 + label.length * CHAR.edge <= width;
  return { points, lx: fits ? mx + 7 : mx - 7, ly: my + 3, anchor: fits ? "start" : "end" };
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
