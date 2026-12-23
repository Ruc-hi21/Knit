// End-to-end encryption. Letters are locked here, before they leave the browser.
//
//   master secret (stays in this browser, never sent)
//     |- owner token   sent to the database to prove ownership
//     '- letter key    one per letter, travels only in the link after the '#'
//
// The database receives a "box": v1.<salt>.<iv>.<ciphertext>. It can't be opened without the letter key.

const SECRET = 'woolmail.secret';
const PAD = 1024;                       // hides the exact length of a letter
const enc = new TextEncoder(), dec = new TextDecoder('utf-8', { fatal: true });
const AAD = enc.encode('woolmail letter v1');

const toB64 = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export const randomId = (bytes = 16) => toB64(crypto.getRandomValues(new Uint8Array(bytes)));

function master() {
  let secret = localStorage.getItem(SECRET);
  if (!secret) localStorage.setItem(SECRET, (secret = randomId(32)));
  return fromB64(secret);
}

async function derive(purpose, salt) {
  const base = await crypto.subtle.importKey('raw', master(), 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(purpose) }, base, 256));
}

export const ownerToken = async () => toB64(await derive('woolmail owner', new Uint8Array(32)));

const aes = (raw, use) => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, [use]);

/** Encrypt a letter. Reusing a box's salt keeps its link working after an edit. */
export async function lock({ to, from, body }, oldBox) {
  const salt = oldBox ? fromB64(oldBox.split('.')[1]) : crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));      // must be new every time
  const raw = await derive('woolmail letter', salt);
  const text = enc.encode(JSON.stringify({ to, from, body }));
  const padded = new Uint8Array(Math.ceil((text.length + 1) / PAD) * PAD).fill(32);   // spaces after JSON are ignored
  padded.set(text);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: AAD }, await aes(raw, 'encrypt'), padded);
  return { box: ['v1', toB64(salt), toB64(iv), toB64(new Uint8Array(sealed))].join('.'), key: toB64(raw) };
}

/** Decrypt a box with the key from a link. Throws 'locked' if the key is wrong or the box was altered. */
export async function unlock(box, key) {
  try {
    const [version, , iv, sealed] = box.split('.');
    if (version !== 'v1') throw 0;
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64(iv), additionalData: AAD }, await aes(fromB64(key), 'decrypt'), fromB64(sealed));
    const { to, from, body } = JSON.parse(dec.decode(plain));
    return { to: String(to).slice(0, 40), from: String(from).slice(0, 40), body: String(body).slice(0, 3000) };
  } catch { throw new Error('locked'); }
}

/** Decrypt one of this browser's own boxes. */
export async function unlockOwn(box) {
  let salt;
  try { salt = fromB64(box.split('.')[1]); } catch { throw new Error('locked'); }
  const key = toB64(await derive('woolmail letter', salt));
  return { key, ...(await unlock(box, key)) };
}
