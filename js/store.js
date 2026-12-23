import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { lock, ownerToken, randomId, unlock, unlockOwn } from './crypto.js';

export const MAX_LETTERS = 5;
export const LETTER_DAYS = 21;                 // keep in step with supabase/schema.sql
export const isPreview = !(SUPABASE_URL && SUPABASE_KEY);

const LOCAL = 'woolmail.boxes';

async function rpc(name, args) {
  const res = await fetch(`${SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'content-type': 'application/json' },
    body: JSON.stringify(args),
    credentials: 'omit',
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
  return data;
}

const fromRow = (r) => ({ id: r.id, box: r.box, expires: Date.parse(r.expires_at) });

// Both backends only ever handle locked boxes: { id, box, expires }
const remote = {
  list: async () => (await rpc('list_letters', { p_key: await ownerToken() })).map(fromRow),
  get: async (id) => (await rpc('get_letter', { p_id: id })).map(fromRow)[0] || null,
  create: async (box) => rpc('create_letter', { p_key: await ownerToken(), p_box: box }),
  update: async (id, box) => rpc('update_letter', { p_key: await ownerToken(), p_id: id, p_box: box }),
  remove: async (id) => rpc('delete_letter', { p_key: await ownerToken(), p_id: id }),
};

const fullTerm = () => Date.now() + LETTER_DAYS * 864e5;
const write = (all) => localStorage.setItem(LOCAL, JSON.stringify(all));
/** Preview letters, after deleting any that have expired. */
function read() {
  const all = JSON.parse(localStorage.getItem(LOCAL) || '[]');
  const live = all.map((l) => ({ ...l, expires: l.expires || fullTerm() })).filter((l) => l.expires > Date.now());
  if (JSON.stringify(live) !== JSON.stringify(all)) write(live);
  return live;
}

const local = {
  list: async () => read(),
  get: async (id) => read().find((l) => l.id === id) || null,
  async create(box) {
    const all = read(), id = randomId(9);
    if (all.length >= MAX_LETTERS) throw new Error('shelf_full');
    write([...all, { id, box, expires: fullTerm() }]);
    return id;
  },
  async update(id, box) {
    const all = read(), found = all.some((l) => l.id === id);
    write(all.map((l) => (l.id === id ? { ...l, box } : l)));
    return found;
  },
  async remove(id) {
    write(read().filter((l) => l.id !== id));
    return true;
  },
};

const backend = isPreview ? local : remote;

// Letters saved by the first preview version weren't encrypted. Lock them, then drop the readable copy.
const OLD = 'woolmail.letters';
if (isPreview && localStorage.getItem(OLD)) {
  const old = JSON.parse(localStorage.getItem(OLD));
  const boxes = await Promise.all(old.map(async ({ id, ...letter }) => ({ id, box: (await lock(letter)).box })));
  write([...read(), ...boxes].slice(0, MAX_LETTERS));
  localStorage.removeItem(OLD);
}

export const store = {
  /** This browser's letters. One that can't be unlocked comes back as { id, broken: true }. */
  async list() {
    return Promise.all((await backend.list()).map(async ({ id, box, expires }) => {
      try { return { id, box, expires, ...(await unlockOwn(box)) }; } catch { return { id, expires, broken: true }; }
    }));
  },
  own: async (id) => (await store.list()).find((l) => l.id === id && !l.broken) || null,
  /** Someone's letter, opened with the key from their link. */
  async get(id, key) {
    const row = await backend.get(id);
    return row && { expires: row.expires, ...(await unlock(row.box, key)) };
  },
  async create(letter) {
    const { box, key } = await lock(letter);
    return { id: await backend.create(box), key };
  },
  async update(id, letter) {
    const old = await store.own(id);
    if (!old) throw new Error('not_found');
    const { box, key } = await lock(letter, old.box);
    if (!(await backend.update(id, box))) throw new Error('not_found');
    return { id, key };
  },
  async remove(id) {
    if (!(await backend.remove(id))) throw new Error('not_found');
  },
};

// Everything sits after the '#', which browsers never send to a server.
export const linkTo = ({ id, key }) => `${location.origin}${location.pathname}#read/${id}/${key}`;
