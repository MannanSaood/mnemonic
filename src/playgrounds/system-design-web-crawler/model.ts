// Web crawler playground: crawl three small shops and see what sets the time.
//
// After this, the reader can answer: "Why do more workers not make a crawl faster, and why does a
// crawler fetch the same page twice?"
// Core insight: a shop accepts about one request a second from you, so the largest shop sets the
// time and extra workers have nothing to do. The seconds you can save are the ones spent on pages
// you already have under another address.
//
// Assumed, not measured: a fetch takes one second, a polite crawler asks each shop once a second,
// and a shop that gets more than 2 requests in one second for the third time blocks the crawler.
// Pure and deterministic.

export type Host = "shop" | "books" | "tools";
export const HOSTS: { id: Host; name: string; pages: number }[] = [
  { id: "shop", name: "big shop", pages: 40 },
  { id: "books", name: "book shop", pages: 12 },
  { id: "tools", name: "tool shop", pages: 12 },
];
export const PAGES = HOSTS.reduce((n, h) => n + h.pages, 0);
export const POLITE = 2;
export const STRIKES = 3;
export const WORKER_CHOICES = [1, 4, 16] as const;

export type Frontier = "line" | "hosts";
export type Compare = "written" | "cleaned";
export interface Config { frontier: Frontier; workers: number; compare: Compare }

/** The forms in which links name one page. Cleaning makes the first three equal; the last is another path. */
export type Form = "plain" | "tracking" | "spelling" | "category";
export interface Url { host: Host; page: number; form: Form }
export const example: Record<Form, string> = {
  plain: "https://shop.example/p/7",
  tracking: "https://shop.example/p/7?utm_source=mail",
  spelling: "HTTPS://Shop.example:443/p/7#reviews",
  category: "https://shop.example/sale/7",
};

const keyOf = (u: Url, compare: Compare) =>
  `${u.host}/${u.page}/${compare === "cleaned" && u.form !== "category" ? "plain" : u.form}`;

/** The links on a page: two pages further down, some of them also under a second or third address. */
export function linksOf(u: Url): Url[] {
  const { pages } = HOSTS.find((h) => h.id === u.host)!;
  const out: Url[] = [];
  for (const page of [2 * u.page + 1, 2 * u.page + 2]) {
    if (page >= pages) continue;
    out.push({ host: u.host, page, form: "plain" });
    if (page % 2 === 0) out.push({ host: u.host, page, form: "tracking" });
    if (page % 3 === 0) out.push({ host: u.host, page, form: "spelling" });
    if (page % 10 === 0) out.push({ host: u.host, page, form: "category" });
  }
  return out;
}

export interface Run {
  config: Config;
  seconds: number;
  /** requests in each second, per shop */
  perSecond: Record<Host, number[]>;
  /** the most one shop got in one second */
  peak: number;
  blocked: Host[];
  fetched: number;
  /** fetches of a page that was already there */
  repeats: number;
  /** different pages found, of PAGES */
  found: number;
  /** requests the largest shop had to answer */
  largest: number;
}

const each = <T>(f: () => T): Record<Host, T> => ({ shop: f(), books: f(), tools: f() });

export function crawl(config: Config): Run {
  const line: Url[] = [], lines = each<Url[]>(() => []);
  const seen = new Set<string>(), have = new Set<string>();
  const perSecond = each<number[]>(() => []), strikes = each(() => 0);
  const blocked: Host[] = [];
  let fetched = 0, repeats = 0, turn = 0;

  const add = (u: Url) => {
    const key = keyOf(u, config.compare);
    if (seen.has(key)) return;
    seen.add(key);
    (config.frontier === "line" ? line : lines[u.host]).push(u);
  };
  for (const h of HOSTS) add({ host: h.id, page: 0, form: "plain" });

  const next = (): Url[] => {
    if (config.frontier === "line") return line.splice(0, config.workers);
    // one request per shop, starting with the shop that has waited longest
    const picked: Url[] = [];
    for (let i = 0; i < HOSTS.length && picked.length < config.workers; i++) {
      const u = lines[HOSTS[(turn + i) % HOSTS.length].id].shift();
      if (u) picked.push(u);
    }
    turn += config.workers;
    return picked;
  };

  let seconds = 0;
  for (let batch = next(); batch.length || lines.shop.length + lines.books.length + lines.tools.length; batch = next()) {
    seconds++;
    for (const { id } of HOSTS) {
      const here = batch.filter((u) => u.host === id);
      perSecond[id].push(here.length);
      const shut = blocked.includes(id);
      if (!shut) for (const u of here) {
        fetched++;
        const page = `${u.host}/${u.page}`;
        if (have.has(page)) repeats++;
        have.add(page);
        linksOf(u).forEach(add);
      }
      if (!shut && here.length > POLITE && ++strikes[id] === STRIKES) blocked.push(id);
    }
  }
  return {
    config, seconds, perSecond, blocked, fetched, repeats, found: have.size,
    peak: Math.max(...HOSTS.flatMap((h) => perSecond[h.id])),
    largest: perSecond.shop.reduce((a, b) => a + b, 0),
  };
}

export interface State {
  config: Config;
  /** newest first, one per setting */
  runs: Run[];
  prediction: string | null;
  revealed: boolean;
}
export type Action =
  | { type: "set"; config: Partial<Config> }
  | { type: "run" }
  | { type: "predict"; value: string }
  | { type: "reset" };

export const init = (): State => ({ config: { frontier: "line", workers: 16, compare: "written" }, runs: [], prediction: null, revealed: false });
export const same = (a: Config, b: Config) => a.frontier === b.frontier && a.workers === b.workers && a.compare === b.compare;

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset": return init();
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "set": return { ...s, config: { ...s.config, ...a.config } };
    case "run": {
      const runs = [crawl(s.config), ...s.runs.filter((r) => !same(r.config, s.config))].slice(0, 6);
      const polite = (workers: number) => runs.some((r) => r.config.frontier === "hosts" && r.config.workers === workers);
      return { ...s, runs, revealed: s.revealed || (polite(4) && polite(16)) };
    }
  }
}
