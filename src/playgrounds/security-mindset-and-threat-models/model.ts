// Threat-model a password reset: a data-flow diagram, STRIDE per element, controls and residual risk.
//
// After this, the reader can answer: why does a review that lists security features (HTTPS, a
// token, hashed passwords) miss the threats, and what finds them? (Walking every element of a
// data-flow diagram with the STRIDE questions that apply to its kind. One open route is enough
// for the attacker, a control only helps if it answers the threat it is chosen for, and some risk
// is always left: you accept it on purpose and write it down.)
//
// The feature is "reset your password by email". The reader first ships it with the team's
// feature list and sees how many ways in it leaves. Then they click elements of the diagram, ask
// the STRIDE questions that apply to each kind of element, and pick a control for each threat
// they find. The attacker panel shows which goals the attacker still reaches and by which route.
// Plain state + a pure step function.

export type Letter = "S" | "T" | "R" | "I" | "D" | "E";
export const LETTERS: Letter[] = ["S", "T", "R", "I", "D", "E"];

export const STRIDE: Record<Letter, { name: string; property: string; question: string }> = {
  S: { name: "Spoofing", property: "authentication", question: "Can someone pretend to be another user or system here?" },
  T: { name: "Tampering", property: "integrity", question: "Can someone change data or code they should not?" },
  R: { name: "Repudiation", property: "non-repudiation", question: "Can someone deny doing it, because nothing records it?" },
  I: { name: "Information disclosure", property: "confidentiality", question: "Can someone read what they should not?" },
  D: { name: "Denial of service", property: "availability", question: "Can someone stop it working for others?" },
  E: { name: "Elevation of privilege", property: "authorisation", question: "Can someone do more than they are allowed to?" },
};

export type Kind = "external" | "process" | "store" | "flow";
export const KIND_NAME: Record<Kind, string> = {
  external: "external entity",
  process: "process",
  store: "data store",
  flow: "data flow",
};
/** STRIDE per element (Shostack): which questions apply to each kind of element. */
export const APPLIES: Record<Kind, Letter[]> = {
  external: ["S", "R"],
  process: ["S", "T", "R", "I", "D", "E"],
  store: ["T", "I", "D"],
  flow: ["T", "I", "D"],
};

export type Zone = "internet" | "service" | "third";
export const ZONE_NAME: Record<Zone, string> = {
  internet: "Internet: anyone",
  service: "Our service",
  third: "Mail provider",
};

export interface Element { id: string; name: string; kind: Kind; zone: Zone; sub: string; crosses?: string }
export const ELEMENTS: Element[] = [
  { id: "visitor", name: "Visitor's browser", kind: "external", zone: "internet", sub: "types an email, later a new password" },
  { id: "req", name: "Form posts", kind: "flow", zone: "internet", sub: "email → API, token + password → API", crosses: "internet → our service" },
  { id: "api", name: "Reset API", kind: "process", zone: "service", sub: "/password-reset, /confirm" },
  { id: "tokens", name: "reset_tokens", kind: "store", zone: "service", sub: "token → user_id" },
  { id: "users", name: "users", kind: "store", zone: "service", sub: "email, password hash, sessions" },
  { id: "mail", name: "Reset email", kind: "flow", zone: "service", sub: "API → provider → inbox, carries the link", crosses: "our service → mail provider" },
  { id: "inbox", name: "Mail provider + inbox", kind: "external", zone: "third", sub: "holds the link until clicked" },
];
export const elementById = (id: string) => ELEMENTS.find((e) => e.id === id)!;

/** The team's feature-list review: what it ticked, and which cells those ticks really answer. */
export const FEATURE_LIST = [
  { id: "https", label: "HTTPS everywhere", cell: "req:T" },
  { id: "token", label: "Reset needs a token from the email", cell: "visitor:S" },
  { id: "hashed", label: "Passwords stored with bcrypt", cell: "users:I" },
];

export type Effect = "mitigate" | "accept" | "wrong" | "opens";
export interface Control { id: string; label: string; effect: Effect; why: string }
export interface Threat {
  id: string;
  letter: Letter;
  title: string;
  story: string;
  cells: string[];
  /** The attacker goal this threat is a route to. */
  goal: string;
  controls: Control[];
}

export const THREATS: Threat[] = [
  {
    id: "guessable", letter: "S", goal: "takeover", cells: ["api:S"],
    title: "Guessable reset token",
    story: "The token comes from the clock or a non-crypto random function. Whoever asks for a reset knows roughly when it was made and can try the nearby values at /confirm.",
    controls: [
      { id: "csprng", label: "32 bytes from the OS CSPRNG", effect: "mitigate", why: "256 random bits: nothing to predict and far too many values to try." },
      { id: "login", label: "Require login to reset", effect: "wrong", why: "The person resetting cannot log in; that is why they are here. Authentication is the wrong tool." },
      { id: "ratelimit", label: "Rate-limit /confirm by IP", effect: "wrong", why: "A clock-based token has a few thousand likely values. Spread over many IPs, a limit per IP only slows the attacker down." },
    ],
  },
  {
    id: "host", letter: "T", goal: "takeover", cells: ["api:T"],
    title: "Reset link built from the Host header",
    story: "The link in the email uses the request's Host header. The attacker asks for a reset of the victim's account with Host set to their own domain, and the victim's genuine email links there. One click hands over the token.",
    controls: [
      { id: "baseurl", label: "Build links from a configured base URL", effect: "mitigate", why: "The request no longer decides where the link points." },
      { id: "https", label: "HTTPS", effect: "wrong", why: "TLS protects bytes in transit. The attacker chose the bytes; the link is wrong before it is encrypted." },
      { id: "email", label: "Validate the email address format", effect: "wrong", why: "The victim's real address is valid. The poison is in another header." },
    ],
  },
  {
    id: "plaintext", letter: "I", goal: "takeover", cells: ["tokens:I"],
    title: "Tokens stored as plain text",
    story: "Anyone who can read reset_tokens (a backup, a read replica, an injection bug in another feature) holds working reset links for every pending request.",
    controls: [
      { id: "sha256", label: "Store SHA-256 of the token, look up by hash", effect: "mitigate", why: "The table holds only hashes. A 256-bit random token cannot be guessed from its hash, so a fast hash is enough." },
      { id: "bcrypt", label: "bcrypt each token", effect: "wrong", why: "A salted slow hash cannot be looked up by value, and the token is not a weak password. It breaks the lookup and buys nothing." },
      { id: "disk", label: "Encrypt the database disk", effect: "wrong", why: "That protects a stolen disk. A backup or a query reads the table decrypted." },
    ],
  },
  {
    id: "linger", letter: "I", goal: "takeover", cells: ["mail:I"],
    title: "Link works forever and more than once",
    story: "The token never expires and is never deleted. It sits in the inbox, in forwarded mail and in mail logs, and any copy resets the password months later.",
    controls: [
      { id: "expire", label: "Expire after 30 minutes, delete on first use", effect: "mitigate", why: "An old copy of the email is now useless, and a used link cannot be replayed." },
      { id: "hash", label: "Hash the token in the database", effect: "wrong", why: "The email still carries the token itself, and it still works." },
      { id: "tls", label: "Require TLS between mail servers", effect: "wrong", why: "That protects the email on the wire, not the copy that sits in the mailbox." },
    ],
  },
  {
    id: "referer", letter: "I", goal: "takeover", cells: ["req:I"],
    title: "Token leaks in the Referer header",
    story: "The token is in the reset page's URL. That page loads an analytics script and links to the help centre, so the browser sends the full URL to those third parties.",
    controls: [
      { id: "policy", label: "Referrer-Policy: no-referrer, no third-party scripts on that page", effect: "mitigate", why: "The URL with the token no longer leaves for other sites." },
      { id: "https", label: "HTTPS", effect: "wrong", why: "The Referer travels inside TLS to the third party. TLS hides it from the network, not from the receiver." },
      { id: "hash", label: "Hash the token in the database", effect: "wrong", why: "The leaked copy is the token itself, from the URL." },
    ],
  },
  {
    id: "enum", letter: "I", goal: "enumerate", cells: ["api:I"],
    title: "Reply reveals who has an account",
    story: "Unknown emails get \"no account with that email\", and a faster reply. Anyone can test a list of addresses, then phish or stuff credentials against the hits.",
    controls: [
      { id: "same", label: "Same reply and same work for every email; send mail from a queue", effect: "mitigate", why: "Message, status and timing no longer depend on whether the account exists." },
      { id: "message", label: "Same message, but skip the work for unknown emails", effect: "wrong", why: "The message matches, the timing does not. Looking up a user and sending mail is measurably slower than returning at once." },
      { id: "captcha", label: "Add a CAPTCHA", effect: "wrong", why: "It slows bulk testing but the answer still differs per email. Use it on top of a constant reply, not instead." },
    ],
  },
  {
    id: "flood", letter: "D", goal: "flood", cells: ["api:D", "req:D"],
    title: "Unlimited reset requests",
    story: "A script asks for thousands of resets for one victim, filling their inbox, or one each for a million addresses on your mail bill and sender reputation.",
    controls: [
      { id: "limit", label: "Rate-limit per account and per IP", effect: "mitigate", why: "One victim gets a handful of emails an hour, and bulk sending stops at the limit." },
      { id: "lockout", label: "Lock the account after 3 reset requests", effect: "wrong", why: "Now anyone can lock out any account they know the email for. OWASP warns against exactly this." },
      { id: "login", label: "Require login to reset", effect: "wrong", why: "Users who forgot their password cannot log in. The feature stops existing." },
    ],
  },
  {
    id: "sessions", letter: "E", goal: "stayin", cells: ["api:E"],
    title: "Reset leaves old sessions alive",
    story: "The password changes but every existing session stays valid. An attacker who already stole a session keeps it after the owner resets, which is often why the owner reset.",
    controls: [
      { id: "revoke", label: "Revoke all sessions and email the owner", effect: "mitigate", why: "The reset now ends every session, and the owner hears about it." },
      { id: "strong", label: "Require a strong new password", effect: "wrong", why: "A good password does nothing about a session that was stolen before the change." },
      { id: "autologin", label: "Log the user in after the reset", effect: "wrong", why: "That adds a session; it ends none. OWASP advises sending the user through the normal login instead." },
    ],
  },
  {
    id: "audit", letter: "R", goal: "deny", cells: ["visitor:R", "api:R"],
    title: "No record of who reset what",
    story: "A customer says they never reset their password. Nothing shows who asked, from which IP, or when the link was used.",
    controls: [
      { id: "log", label: "Log request and confirm events with user, IP and time", effect: "mitigate", why: "Support can now answer the question, and alerts can watch the log." },
      { id: "captcha", label: "Add a CAPTCHA", effect: "wrong", why: "It proves a human was there, not which one, and it records nothing." },
      { id: "accept", label: "Accept it", effect: "wrong", why: "Logging two events is cheap, and account takeover disputes are common. This is not a risk to accept." },
    ],
  },
  {
    id: "inbox", letter: "S", goal: "takeover", cells: ["inbox:S"],
    title: "Attacker already controls the mailbox",
    story: "Email reset trusts whoever reads the inbox. If the attacker has the victim's mailbox, they receive the link just like the owner.",
    controls: [
      { id: "accept", label: "Accept and document; offer a second factor for high-value accounts", effect: "accept", why: "No change to this feature can fix a stolen mailbox. Write the risk down and reduce it elsewhere." },
      { id: "hash", label: "Hash the token in the database", effect: "wrong", why: "The attacker reads the token from the email, not the database." },
      { id: "short", label: "Expire the link after 5 minutes", effect: "wrong", why: "Someone watching the mailbox clicks within seconds." },
    ],
  },
  {
    id: "outage", letter: "D", goal: "block", cells: ["mail:D"],
    title: "Mail provider outage stops all resets",
    story: "If the provider is down or blocks our sender, nobody can reset a password until it recovers.",
    controls: [
      { id: "accept", label: "Accept; queue and retry, keep the same reply", effect: "accept", why: "A few hours without resets is tolerable, and retries catch up. Write it down with the provider's SLA." },
      { id: "screen", label: "If mail fails, show the link on screen", effect: "opens", why: "Now the visitor never proves they own the inbox: anyone can reset any account. This control opens a takeover route." },
      { id: "sms", label: "Fall back to SMS without verifying the number", effect: "wrong", why: "There is no verified number to send to. You would need a second channel the user set up beforehand." },
    ],
  },
];
export const threatById = (id: string) => THREATS.find((t) => t.id === id)!;

/** What each applicable cell holds: a threat, a tick on the feature list, or nothing new. */
export type Cell = { kind: "threat"; threat: string } | { kind: "baseline"; text: string } | { kind: "none"; text: string };
export const CELLS: Record<string, Cell> = {
  "visitor:S": { kind: "baseline", text: "Anyone may ask to reset anyone's password. That is fine by design: only the owner's inbox gets the token. (Feature list: reset needs a token.) It rests on two assumptions, though: the token cannot be guessed, and only the owner reads the inbox." },
  "visitor:R": { kind: "threat", threat: "audit" },
  "req:T": { kind: "baseline", text: "HTTPS stops anyone on the network changing the form posts. (Feature list: HTTPS.)" },
  "req:I": { kind: "threat", threat: "referer" },
  "req:D": { kind: "threat", threat: "flood" },
  "api:S": { kind: "threat", threat: "guessable" },
  "api:T": { kind: "threat", threat: "host" },
  "api:R": { kind: "threat", threat: "audit" },
  "api:I": { kind: "threat", threat: "enum" },
  "api:D": { kind: "threat", threat: "flood" },
  "api:E": { kind: "threat", threat: "sessions" },
  "tokens:T": { kind: "none", text: "Only the API writes here. Writing to it needs database access, which is a bigger breach than this feature." },
  "tokens:I": { kind: "threat", threat: "plaintext" },
  "tokens:D": { kind: "none", text: "One row per request. Rate limits on requests bound its growth; a nightly job deletes expired rows." },
  "users:T": { kind: "none", text: "This feature writes only the new password hash, through the API, after a valid token." },
  "users:I": { kind: "baseline", text: "A leak of this table exposes bcrypt hashes, slow to crack. (Feature list: passwords stored with bcrypt.)" },
  "users:D": { kind: "none", text: "Nothing new: the feature reads one row per request." },
  "mail:T": { kind: "none", text: "Mail between providers is outside your code. The fixes that matter here are a short expiry and single use, which you meet under disclosure." },
  "mail:I": { kind: "threat", threat: "linger" },
  "mail:D": { kind: "threat", threat: "outage" },
  "inbox:S": { kind: "threat", threat: "inbox" },
  "inbox:R": { kind: "none", text: "The provider keeps its own logs; this feature records its own events on the API side." },
};
/** Every (element, letter) pair STRIDE per element asks about. */
export const ALL_CELLS = ELEMENTS.flatMap((e) => APPLIES[e.kind].map((l) => `${e.id}:${l}`));
export const applies = (cell: string) => ALL_CELLS.includes(cell);

export interface Goal { id: string; title: string }
export const GOALS: Goal[] = [
  { id: "takeover", title: "Take over an account you choose" },
  { id: "enumerate", title: "Learn which emails have accounts" },
  { id: "stayin", title: "Stay logged in after the owner resets" },
  { id: "flood", title: "Flood an inbox or run up the mail bill" },
  { id: "deny", title: "Reset an account and leave no trace" },
  { id: "block", title: "Stop everyone resetting" },
];
/** A route the reader's own control creates, not one in the original design. */
export const SCREEN_ROUTE = { id: "screen", title: "Reset link shown on screen when mail fails" };

export interface State {
  selected: string | null;
  asked: string[];
  /** Threat ids, in the order the reader found them. */
  found: string[];
  chosen: Record<string, string>;
  last: string | null;
  shipped: boolean;
  finished: boolean;
}

export type Action =
  | { type: "select"; id: string }
  | { type: "ask"; cell: string }
  | { type: "choose"; threat: string; control: string }
  | { type: "ship" }
  | { type: "finish" }
  | { type: "reset" };

export const init = (): State => ({ selected: null, asked: [], found: [], chosen: {}, last: null, shipped: false, finished: false });

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "reset":
      return init();
    case "select":
      return ELEMENTS.some((e) => e.id === a.id) ? { ...s, selected: a.id } : s;
    case "ask": {
      if (!applies(a.cell)) return s;
      const c = CELLS[a.cell];
      const asked = s.asked.includes(a.cell) ? s.asked : [...s.asked, a.cell];
      const found = c.kind === "threat" && !s.found.includes(c.threat) ? [...s.found, c.threat] : s.found;
      return { ...s, asked, found, last: a.cell, selected: a.cell.split(":")[0] };
    }
    case "choose": {
      if (!s.found.includes(a.threat) && !s.finished) return s;
      if (!threatById(a.threat).controls.some((c) => c.id === a.control)) return s;
      return { ...s, chosen: { ...s.chosen, [a.threat]: a.control } };
    }
    case "ship":
      return { ...s, shipped: true };
    case "finish":
      return { ...s, finished: true, shipped: true };
  }
}

export type Status = "unfound" | "open" | "wrong" | "mitigated" | "accepted";

export function controlOf(s: State, threat: string): Control | null {
  const id = s.chosen[threat];
  return id ? threatById(threat).controls.find((c) => c.id === id) ?? null : null;
}

export function status(s: State, threat: string): Status {
  const c = controlOf(s, threat);
  if (c?.effect === "mitigate") return "mitigated";
  if (c?.effect === "accept") return "accepted";
  if (c) return "wrong";
  return s.found.includes(threat) ? "open" : "unfound";
}

/** Does this threat still give the attacker its route? Accepted risk still works; it is just known. */
const works = (st: Status) => st !== "mitigated";

export interface Route { id: string; title: string; works: boolean; status: Status | "created" }
export interface GoalView { goal: Goal; routes: Route[]; reached: boolean; onlyAccepted: boolean }

export function attacker(s: State): GoalView[] {
  return GOALS.map((goal) => {
    const routes: Route[] = THREATS.filter((t) => t.goal === goal.id).map((t) => {
      const st = status(s, t.id);
      return { id: t.id, title: t.title, works: works(st), status: st };
    });
    if (goal.id === "takeover" && controlOf(s, "outage")?.effect === "opens")
      routes.push({ id: SCREEN_ROUTE.id, title: SCREEN_ROUTE.title, works: true, status: "created" });
    const live = routes.filter((r) => r.works);
    return { goal, routes, reached: live.length > 0, onlyAccepted: live.length > 0 && live.every((r) => r.status === "accepted") };
  });
}

/** The team's feature-list review, with no threat modelling: what the attacker gets. */
export function featureListAttack() {
  const g = attacker(init());
  return {
    goalsReached: g.filter((x) => x.reached).length,
    takeoverRoutes: g.find((x) => x.goal.id === "takeover")!.routes.filter((r) => r.works).length,
    threatsAnswered: 0,
  };
}

export function score(s: State) {
  const g = attacker(s);
  const take = g.find((x) => x.goal.id === "takeover")!;
  return {
    asked: s.asked.length,
    cells: ALL_CELLS.length,
    found: s.found.length,
    total: THREATS.length,
    mitigated: THREATS.filter((t) => status(s, t.id) === "mitigated").length,
    accepted: THREATS.filter((t) => status(s, t.id) === "accepted").length,
    wrong: THREATS.filter((t) => status(s, t.id) === "wrong").length,
    missed: THREATS.filter((t) => !s.found.includes(t.id)).map((t) => t.id),
    goalsReached: g.filter((x) => x.reached).length,
    goalsOnlyAccepted: g.filter((x) => x.onlyAccepted).length,
    takeoverRoutes: take.routes.filter((r) => r.works).length,
    takeoverLive: take.routes.filter((r) => r.works).map((r) => r.title),
  };
}

export const challenges = (s: State) => {
  const sc = score(s);
  return {
    shipped: s.shipped,
    firstThreat: sc.found > 0,
    allFound: sc.found === sc.total,
    closeTakeover: attacker(s).find((g) => g.goal.id === "takeover")!.routes.every((r) => !r.works || r.status === "accepted"),
    residualOnly: sc.found === sc.total && attacker(s).every((g) => !g.reached || g.onlyAccepted),
  };
};

const n = (k: number, one: string, many = one + "s") => `${k} ${k === 1 ? one : many}`;

/** The closing sentence, in the reader's own numbers. */
export function summary(s: State): string {
  const f = featureListAttack();
  const sc = score(s);
  const parts = [
    `The feature list ticked ${FEATURE_LIST.length} boxes and left the attacker ${f.goalsReached} of ${GOALS.length} goals, with ${n(f.takeoverRoutes, "way")} to take over an account.`,
    `Your walk asked ${sc.asked} of ${sc.cells} STRIDE questions, found ${sc.found} of ${sc.total} threats, closed ${sc.mitigated} and accepted ${sc.accepted}${sc.wrong ? `; ${n(sc.wrong, "control")} you picked did not answer its threat` : ""}.`,
  ];
  if (sc.takeoverRoutes === 0) parts.push("No route to take over an account is left.");
  else parts.push(`Account takeover still works by ${n(sc.takeoverRoutes, "route")}: ${sc.takeoverLive.join("; ")}.`);
  if (sc.goalsReached > sc.goalsOnlyAccepted) parts.push(`The attacker still reaches ${n(sc.goalsReached - sc.goalsOnlyAccepted, "goal")} you did not choose to accept.`);
  else if (sc.goalsReached) parts.push(`What is left is the risk you accepted on purpose and wrote down.`);
  parts.push("Think like the attacker: list the assets, find where trust changes, and question each assumption the design rests on.");
  return parts.join(" ");
}
