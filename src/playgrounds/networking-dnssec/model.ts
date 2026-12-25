// After this, the reader can answer: what does DNSSEC protect, and how can I take my own domain down with it?
// Insight: the parent zone holds a fingerprint of the child's key. The check that throws away a forged
// answer throws away yours as well, when the fingerprint and the key no longer belong together.

export type Prediction = "all" | "plain" | "none";
export type Key = "old" | "new";
export type Verdict = "secure" | "insecure" | "bogus";
export interface Fingerprints { old: boolean; new: boolean }
export interface State {
  provider: Key;            // whose servers and key answer for example.com
  parent: Fingerprints;     // DS records in the com zone now
  cached: Fingerprints;     // DS records that resolvers still remember, for up to a day
  forged: boolean; expired: boolean;
  day: number; badDays: number;
  prediction: Prediction | null; revealed: boolean;
}
export type Action =
  | { type: "predict"; value: Prediction } | { type: "switch" } | { type: "ds"; key: Key } | { type: "wait" }
  | { type: "forge" } | { type: "expire" } | { type: "reset" };

/** What a checking resolver concludes about the zone, from the fingerprints it holds. */
export function verdict(s: State): Verdict {
  if (!s.cached.old && !s.cached.new) return "insecure"; // the parent says: this zone is not signed
  if (!s.cached[s.provider]) return "bogus";             // no fingerprint fits the key
  return s.expired || s.forged ? "bogus" : "secure";
}

export type Got = "real" | "forged" | "servfail";
export function answer(s: State, checks: boolean): Got {
  if (checks && verdict(s) === "bogus") return "servfail";
  return s.forged ? "forged" : "real";
}

export interface Link { name: string; ok: boolean | null; text: string }
/** The checks in order, from the key that every resolver has built in. */
export function chain(s: State): Link[] {
  const has = (["old", "new"] as Key[]).filter((k) => s.cached[k]);
  const fits = s.cached[s.provider];
  const out: Link[] = [
    { name: "root", ok: true, text: "The root key is built into the resolver. It signs the fingerprint of com's key." },
    { name: "com", ok: true, text: has.length ? `com signs a fingerprint of the ${has.join(" and the ")} key of example.com.` : "com signs the statement that example.com has no fingerprint." },
  ];
  if (!has.length) return [...out, { name: "example.com", ok: null, text: "Nothing to check against. Any answer is accepted." }];
  out.push({ name: "example.com", ok: fits, text: fits ? `The servers show the ${s.provider} key, and it fits.` : `The servers show the ${s.provider} key, and no fingerprint fits.` });
  if (!fits) return [...out, { name: "pay.example.com", ok: null, text: "Not reached. The key cannot be trusted." }];
  return [...out, s.forged ? { name: "pay.example.com", ok: false, text: "The address was changed on the way, so the signature does not fit it." }
    : s.expired ? { name: "pay.example.com", ok: false, text: "The signature was valid until yesterday." }
    : { name: "pay.example.com", ok: true, text: "The signature fits the address and is in date." }];
}

/** The move is finished: new provider, only the new fingerprint, and every resolver knows it. */
export const moved = (s: State) => s.provider === "new" && s.cached.new && !s.cached.old && s.parent.new && !s.parent.old;

export const init = (): State => ({
  provider: "old", parent: { old: true, new: false }, cached: { old: true, new: false },
  forged: false, expired: false, day: 0, badDays: 0, prediction: null, revealed: false,
});

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "predict": return s.revealed ? s : { ...s, prediction: a.value };
    case "switch": return { ...s, provider: s.provider === "old" ? "new" : "old", expired: false, revealed: true };
    case "ds": return { ...s, parent: { ...s.parent, [a.key]: !s.parent[a.key] } };
    case "wait": return { ...s, day: s.day + 1, badDays: s.badDays + (verdict(s) === "bogus" ? 1 : 0), cached: s.parent };
    case "forge": return { ...s, forged: !s.forged };
    case "expire": return { ...s, expired: !s.expired };
    case "reset": return init();
  }
}
