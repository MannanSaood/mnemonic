// Authenticated-encryption playground: you run the queue between a payout service and its bank.
//
// After this, the reader can answer: the message is encrypted, so what can someone without the
// key do to it? (Change it. Flipping a bit of the ciphertext flips the same bit of the plaintext.
// A tag makes the bank refuse the change, and using a nonce twice gives away both the text of
// other messages and the means to make tags.)
//
// The cipher and the tag are toys with the real shape: ciphertext = plaintext XOR keystream, and
// tag = a polynomial of the ciphertext at a secret point, plus a secret pad for each nonce. The
// numbers are small enough to search in the browser, and useless against real ciphers.
// Plain state + a pure step function.

export type Protect = "only" | "tag";

const KEY = 0x5ec2e7;
/** The tag is computed modulo this prime. Real tags are 128 bits. */
export const P = 65521;

/** A toy keyed function: scrambles its inputs into 32 bits. */
function mix(...xs: number[]): number {
  let h = 0x811c9dc5;
  for (const x of xs) {
    h = Math.imul(h ^ x, 0x01000193);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    h ^= h >>> 16;
  }
  return h >>> 0;
}

export const LEN = 24;
export const AMOUNT_AT = 4;
export const message = (amount: number, account: string) => `PAY ${String(amount).padStart(7, "0")} TO ACCT ${account}`;
const bytes = (t: string) => Array.from(t, (c) => c.charCodeAt(0));
export const text = (b: number[]) => String.fromCharCode(...b);
export const xor = (a: number[], b: number[]) => a.map((x, i) => x ^ b[i]);

const keystream = (nonce: number) => Array.from({ length: LEN }, (_, i) => mix(KEY, nonce, i) & 255);
export const encrypt = (plain: string, nonce: number) => xor(bytes(plain), keystream(nonce));
const decrypt = (cipher: number[], nonce: number) => text(xor(cipher, keystream(nonce)));

/** The public half of the tag: the ciphertext as a polynomial, evaluated at r. */
export const poly = (cipher: number[], r: number) => cipher.reduce((acc, c) => ((acc + c + 1) * r) % P, 0);
const secretPoint = 2 + (mix(KEY, 1, 2) % (P - 2));
const pad = (nonce: number) => mix(KEY, nonce, 999) % P;
export const makeTag = (cipher: number[], nonce: number) => (poly(cipher, secretPoint) + pad(nonce)) % P;

export interface Sealed { nonce: number; cipher: number[]; tag: number }
const seal = (plain: string, nonce: number): Sealed => {
  const cipher = encrypt(plain, nonce);
  return { nonce, cipher, tag: makeTag(cipher, nonce) };
};

/** The other customer's payout. The reader never sees this text unless the nonce repeats. */
const OTHER = message(48200, "9038");
export const ACCOUNT = "4471";

export interface Delivery {
  protect: Protect;
  reuse: boolean;
  /** Bits changed on the way. */
  flips: number;
  forged: boolean;
  tries: number;
  accepted: boolean;
  /** What the bank decrypted. Null when it refused before decrypting. */
  read: string | null;
  paid: number | null;
  asked: number;
}

export interface State {
  protect: Protect;
  reuse: boolean;
  /** The payout you asked for yourself, so you know its text. */
  amount: number;
  /** Bits to flip in each ciphertext byte. */
  flips: number[];
  at: number;
  /** Has the reader combined the two ciphertexts? */
  combined: boolean;
  /** Tags worked out for the changed message, one for each secret point that fits. */
  forged: number[] | null;
  log: Delivery[];
  /** Text of the other payout, once really recovered. */
  leaked: string | null;
}

export type Action =
  | { type: "protect"; value: Protect }
  | { type: "reuse"; value: boolean }
  | { type: "amount"; value: number }
  | { type: "at"; index: number }
  | { type: "bit"; bit: number }
  | { type: "clear" }
  | { type: "deliver" }
  | { type: "combine" }
  | { type: "forge" }
  | { type: "reset" };

const noFlips = () => Array<number>(LEN).fill(0);
export const init = (): State => ({ protect: "only", reuse: false, amount: 100, flips: noFlips(), at: AMOUNT_AT, combined: false, forged: null, log: [], leaked: null });

export const mine = (s: State): Sealed => seal(message(s.amount, ACCOUNT), 7);
export const theirs = (s: State): Sealed => seal(OTHER, s.reuse ? 7 : 8);
/** Your ciphertext as it leaves the queue, and the text it decrypts to. */
export const altered = (s: State) => xor(mine(s).cipher, s.flips);
export const altText = (s: State) => decrypt(altered(s), 7);
export const flipped = (s: State) => s.flips.reduce((n, f) => n + [0, 1, 2, 3, 4, 5, 6, 7].filter((b) => f & (1 << b)).length, 0);

/** Both ciphertexts and your own text, combined. No key involved. */
export const combine = (s: State) => text(xor(xor(mine(s).cipher, theirs(s).cipher), bytes(message(s.amount, ACCOUNT))));

/**
 * If both tags used the same pad, subtracting them removes it, and only secret points where the
 * two polynomials differ by that much are left. Each gives one tag for the changed message.
 */
export function forgeTags(s: State): number[] {
  const a = mine(s), b = theirs(s), changed = altered(s);
  const gap = (a.tag - b.tag + P) % P;
  const tags: number[] = [];
  for (let r = 1; r < P; r++) {
    if ((poly(a.cipher, r) - poly(b.cipher, r) + P) % P !== gap) continue;
    tags.push((a.tag - poly(a.cipher, r) + poly(changed, r) + P) % P);
  }
  return [...new Set(tags)];
}

const ORDER = /^PAY (\d{7}) TO ACCT (\d{4})$/;
export const paidAmount = (t: string): number | null => { const m = ORDER.exec(t); return m ? Number(m[1]) : null; };

function deliver(s: State): Delivery {
  const cipher = altered(s), good = makeTag(cipher, 7);
  const sent = s.forged ?? [mine(s).tag];
  const hit = sent.indexOf(good);
  const accepted = s.protect === "only" || hit >= 0;
  const read = accepted ? altText(s) : null;
  return {
    protect: s.protect, reuse: s.reuse, flips: flipped(s), forged: s.forged !== null, accepted, read, asked: s.amount,
    tries: s.forged ? (hit < 0 ? sent.length : hit + 1) : 1,
    paid: read === null ? null : paidAmount(read),
  };
}

export function step(s: State, a: Action): State {
  switch (a.type) {
    case "protect": return { ...s, protect: a.value, forged: null };
    case "reuse": return { ...s, reuse: a.value, combined: false, forged: null };
    case "amount": return { ...s, amount: Math.min(9_999_999, Math.max(0, Math.floor(a.value) || 0)), flips: noFlips(), forged: null };
    case "at": return { ...s, at: a.index };
    case "bit": return { ...s, flips: s.flips.map((f, i) => (i === s.at ? f ^ (1 << a.bit) : f)), forged: null };
    case "clear": return { ...s, flips: noFlips(), forged: null };
    case "deliver": return { ...s, log: [...s.log, deliver(s)] };
    case "combine": return { ...s, combined: true, leaked: s.reuse ? combine(s) : s.leaked };
    case "forge": return s.protect === "tag" && flipped(s) > 0 ? { ...s, forged: forgeTags(s) } : s;
    case "reset": return init();
  }
}

export const goals = (s: State) => ({
  raise: s.log.some((d) => d.protect === "only" && d.paid !== null && d.paid > d.asked),
  refused: s.log.some((d) => d.protect === "tag" && d.flips > 0 && !d.accepted),
  leak: s.leaked !== null,
  forge: s.log.some((d) => d.protect === "tag" && d.flips > 0 && d.accepted && d.forged),
});
