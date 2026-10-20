// Listing id ⇄ callback/deep-link token. Telegram caps callback_data and start params at 64 bytes.
// Short reversible ids keep the legacy form "k_12345". Long or lossy ids use "h_<32 hex>" (SHA-256 prefix), mapped through
// D1 table callback_listing_refs (insert once, reuse; never replaced). Old legacy buttons still decode exactly.
const SHORT = { khire: "k", jobploy: "j", work24: "w", work24api: "a", saramin: "s", linkareer: "l", v1365: "v", tour: "t", busanjob: "b", alio: "p", jobicy: "r" };
const LONG = Object.fromEntries(Object.entries(SHORT).map(([a, b]) => [b, a]));
const LEGACY_MAX = 40;

const legacyEnc = (id) => { const [s, ...r] = String(id).split(":"); return `${SHORT[s] || s}_${r.join(":").replace(/[^A-Za-z0-9-]/g, "")}`; };
const legacyDec = (x) => { const m = String(x).match(/^([a-z])_([A-Za-z0-9-]+)$/); return m && LONG[m[1]] ? `${LONG[m[1]]}:${m[2]}` : null; };

// Compact synchronous SHA-256 (UTF-8 input → hex). Pure JS so encodeJobId stays sync; ~µs per id.
const K = new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
export function sha256hex(str) {
  const msg = new TextEncoder().encode(str), len = msg.length, n = ((len + 9 + 63) >> 6) << 6;
  const b = new Uint8Array(n); b.set(msg); b[len] = 0x80;
  const bits = len * 8; for (let i = 0; i < 8; i++) b[n - 1 - i] = Math.floor(bits / 2 ** (8 * i)) & 0xff;
  const H = new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]), W = new Uint32Array(64);
  const r = (x, s) => (x >>> s) | (x << (32 - s));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = (b[o + 4 * i] << 24) | (b[o + 4 * i + 1] << 16) | (b[o + 4 * i + 2] << 8) | b[o + 4 * i + 3];
    for (let i = 16; i < 64; i++) { const a = W[i - 15], c = W[i - 2]; W[i] = (W[i - 16] + (r(a, 7) ^ r(a, 18) ^ (a >>> 3)) + W[i - 7] + (r(c, 17) ^ r(c, 19) ^ (c >>> 10))) >>> 0; }
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += bb; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map((x) => x.toString(16).padStart(8, "0")).join("");
}
export const refToken = (id) => sha256hex(String(id)).slice(0, 32);
/** True when the legacy form is too long for a 64-byte button ("job_"/"apl_…_N"/"rr:x:" prefixes) or doesn't round-trip. */
export const needsRef = (id) => { const e = legacyEnc(id); return e.length > LEGACY_MAX || legacyDec(e) !== String(id); };
export const encodeJobId = (id) => (needsRef(id) ? `h_${refToken(id)}` : legacyEnc(id));
/** → real listing id, or "ref:<token>" (resolved by Store.listing), or null. */
export const decodeJobId = (x) => { const s = String(x); const h = s.match(/^h_([0-9a-f]{32})$/); return h ? `ref:${h[1]}` : legacyDec(s); };
