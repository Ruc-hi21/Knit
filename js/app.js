import { drawMiniEnvelope, drawYoke, layFabric } from './knit.js';
import { MAX_LETTERS, isPreview, linkTo, store } from './store.js';
import { Scene } from './scene.js';

const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DRAFT = 'woolmail.draft';

const WELCOME = {
  to: 'You',
  body: 'Some things are nicer said slowly.\n\nSo here is a letter made of wool. When you’ve read it, let it bloom. It unravels into a rose, and the rose goes off to be stars.\n\nIs there someone who should get one from you?',
  from: '',
};

const day = (ms) => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
function timeLeft(ms) {
  const days = Math.ceil((ms - Date.now()) / 864e5);
  return days > 1 ? `${days} days left` : 'Less than a day left';
}

const wait = (s) => new Promise((r) => setTimeout(r, s * 1000));

function show(id) {
  for (const m of ['night', 'desk', 'write']) $(m).hidden = m !== id;
  document.body.classList.toggle('dark', id === 'night');
  scrollTo(0, 0);
}

// ---------- reading a letter ----------

let scene, visit = 0, action = null;

function say(hint, label = '', fn = null) {
  $('hint').textContent = hint;
  $('touch').hidden = !fn;
  $('touch-label').textContent = label;
  action = fn;
}
$('touch').onclick = () => { const fn = action; action = null; fn?.(); };

function placePaper() {
  if (!scene) return;
  const { dip, top, half } = scene.pocket(), mid = innerWidth / 2;
  $('slot').style.setProperty('--mouth', dip + 'px');
  $('slot').style.clipPath = `polygon(0 0, 100% 0, 100% ${top}px, ${mid + half}px ${top}px, ${mid}px ${dip}px, ${mid - half}px ${top}px, 0 ${top}px)`;
  $('paper').style.maxHeight = `calc(${dip}px - 3.5rem)`;
  $('paper').style.maxWidth = `${half * 1.88}px`;
  $('paper').style.paddingBottom = `${dip - top + 36}px`;
}

const glide = (frames, seconds) => $('paper').animate(frames, { duration: reduced ? 1 : seconds * 1000, easing: 'cubic-bezier(.3,.7,.25,1)', fill: 'both' }).finished;

/** Play a letter. opts.back is where the corner link goes; opts.preview hides sharing talk. */
async function play(letter, opts = {}) {
  const me = ++visit, here = () => me === visit;
  show('night');
  $('paper-to').textContent = `Dear ${letter.to},`;
  if (letter === WELCOME) $('paper-to').textContent = 'Hello, you';
  $('paper-body').textContent = letter.body;
  $('paper-from').textContent = letter.from;
  $('slot').hidden = $('bloom').hidden = $('ending').hidden = true;
  $('night-link').textContent = opts.back ? 'Back to writing' : 'Your letters';
  $('night-link').href = opts.back || '#desk';
  $('reply').hidden = !!opts.back;
  $('ending-line').textContent = letter === WELCOME ? 'Someone’s waiting to hear from you.' : letter.from ? `For ${letter.to}, with love from ${letter.from}` : `For ${letter.to}, with love`;
  $('ending-expiry').hidden = !letter.expires;
  if (letter.expires) $('ending-expiry').textContent = `This letter disappears on ${day(letter.expires)}.`;
  $('again').onclick = () => play(letter, opts);

  try {
    scene ||= new Scene($('sky'), reduced);
  } catch (err) {
    // No WebGL: the words still matter most
    console.warn(err);
    say('');
    Object.assign($('slot').style, { clipPath: 'none', height: '100%' });
    $('slot').hidden = $('ending').hidden = false;
    $('again').hidden = true;
    return;
  }
  scene.onresize = placePaper;
  scene.reset(letter.to);
  scene.start();

  say('Tap the heart to open it', `Open the letter for ${letter.to}`, async () => {
    say('');
    if (!(await scene.to({ split: 1 }, 0.9))) return;
    scene.to({ open: 1 }, 1.3);
    if (!(await scene.to({ drop: 1 }, 1.4, 0.35)) || !here()) return;
    placePaper();
    $('slot').hidden = false;
    $('paper').scrollTop = 0;
    await glide([{ transform: 'translateY(102%)' }, { transform: 'none' }], 1.5);
    if (!here()) return;
    $('paper').focus({ preventScroll: true });
    $('bloom').hidden = false;
  });

  $('bloom').onclick = async () => {
    if ($('bloom').hidden) return;
    $('bloom').hidden = true;
    $('touch').focus();
    await glide([{ transform: 'none' }, { transform: 'translateY(102%)' }], 0.9);
    if (!here()) return;
    $('slot').hidden = true;
    if (!(await scene.to({ bloom: 1 }, 6)) || !here()) return;
    let gone = false;
    const scatter = async () => {
      if (gone || !here()) return;
      gone = true;
      say('');
      if (!(await scene.to({ stars: 1 }, 6)) || !here()) return;
      $('ending').hidden = false;
    };
    say('Tap to send it to the stars', 'Send the rose to the stars', scatter);
    await wait(12);
    scatter();
  };
}

function leaveNight() { visit++; scene?.stop(); scene?.reset(''); say(''); }

function notice(text, retry) {
  visit++; show('night');
  $('slot').hidden = $('bloom').hidden = $('ending').hidden = true;
  $('night-link').textContent = 'Your letters'; $('night-link').href = '#desk';
  say(text, retry ? 'Try again' : '', retry);
}

// ---------- the desk ----------

async function desk() {
  show('desk');
  drawYoke($('yoke'), document.documentElement.clientWidth);
  $('shelf-note').textContent = 'Fetching your letters…';
  let letters;
  try { letters = await store.list(); } catch {
    $('shelf').replaceChildren();
    $('shelf-note').textContent = 'Your letters couldn’t be loaded. Check your connection and reload the page.';
    return;
  }
  const full = letters.length >= MAX_LETTERS;
  $('new').hidden = full; $('full').hidden = !full;
  $('shelf-note').textContent = letters.length
    ? `${letters.length} of ${MAX_LETTERS} spots used. They’re kept with this browser, so come back here to edit them. Each one disappears after three weeks.`
    : 'You can keep five letters here, for three weeks each.';
  $('shelf').replaceChildren(...Array.from({ length: MAX_LETTERS }, (_, i) => peg(letters[i])));
}

function peg(letter) {
  const li = document.createElement('li');
  if (!letter) {
    li.innerHTML = '<div class="blank">Empty</div>';
    return li;
  }
  li.innerHTML = '<button class="open" type="button"><canvas aria-hidden="true"></canvas></button><div class="info"><strong></strong><small></small><div class="acts"><button class="plain" type="button">Share</button><a>Edit</a><button class="plain" type="button">Delete</button></div></div>';
  drawMiniEnvelope(li.querySelector('canvas'), innerWidth <= 820 ? 5 : 6);
  li.querySelector('strong').textContent = letter.broken ? 'This letter can’t be unlocked' : `For ${letter.to}`;
  li.querySelector('small').textContent = timeLeft(letter.expires);
  const open = li.querySelector('.open'), [share, del] = li.querySelectorAll('.plain'), edit = li.querySelector('a');
  open.setAttribute('aria-label', `Open the letter for ${letter.to}`);
  open.onclick = () => { location.href = linkTo(letter); };
  share.onclick = () => shareSheet(letter, letter.to, false);
  edit.href = `#write/${letter.id}`;
  del.onclick = () => removeSheet(letter);
  if (letter.broken) {
    open.disabled = share.hidden = edit.hidden = true;
    open.setAttribute('aria-label', 'Letter that can’t be unlocked');
    del.setAttribute('aria-label', 'Delete the letter that can’t be unlocked');
    return li;
  }
  for (const [el, verb] of [[share, 'Share'], [edit, 'Edit'], [del, 'Delete']]) el.setAttribute('aria-label', `${verb} the letter for ${letter.to}`);
  return li;
}

function shareSheet(letter, to, fresh) {
  const url = linkTo(letter);
  $('share-title').textContent = fresh ? `Your letter for ${to} is saved` : `Share the letter for ${to}`;
  $('share-note').textContent = isPreview
    ? 'Sharing isn’t set up yet, so this link only opens in this browser.'
    : 'This link is also the key, and it’s the only way to read the letter. Send it privately, and send all of it.';
  $('share-link').value = url;
  $('share-open').href = url;
  $('copy').textContent = 'Copy link';
  $('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(url); $('copy').textContent = 'Copied'; }
    catch { $('share-link').select(); $('copy').textContent = 'Press Ctrl+C to copy'; }
  };
  $('send').hidden = !navigator.share || isPreview;
  $('send').onclick = () => navigator.share({ title: 'A letter for you', url }).catch(() => {});
  $('share').showModal();
}
$('share-close').onclick = () => $('share').close();
$('share-link').onfocus = (e) => e.target.select();

function removeSheet(letter) {
  $('remove-title').textContent = letter.broken ? 'Delete this letter?' : `Delete the letter for ${letter.to}?`;
  $('remove-error').textContent = '';
  $('remove-yes').onclick = async () => {
    try { await store.remove(letter.id); $('remove').close(); desk(); }
    catch { $('remove-error').textContent = 'The letter wasn’t deleted. Check your connection and try again.'; }
  };
  $('remove').showModal();
}
$('remove-no').onclick = () => $('remove').close();

// ---------- writing ----------

let editing = null;
const form = $('form');
const values = () => Object.fromEntries(['to', 'body', 'from'].map((k) => [k, form.elements[k].value.trim()]));
const setForm = (l) => { for (const k of ['to', 'body', 'from']) form.elements[k].value = l?.[k] || ''; count(); };
const count = () => { $('count').textContent = `${form.elements.body.value.length} of 3000 characters`; };
const draft = () => { try { return JSON.parse(sessionStorage.getItem(DRAFT)); } catch { return null; } };
const stash = () => sessionStorage.setItem(DRAFT, JSON.stringify({ id: editing, ...values() }));

async function write(id) {
  editing = id || null;
  $('form-error').textContent = '';
  $('write-title').textContent = id ? 'Edit your letter' : 'Write a letter';
  form.querySelector('[type=submit]').textContent = id ? 'Save changes' : 'Save letter';
  const kept = draft();
  setForm(kept && (kept.id || null) === editing ? kept : null);
  show('write');
  if (id && !(kept && kept.id === id)) {
    try {
      const letter = await store.own(id);
      if (editing !== id) return;
      if (letter) setForm(letter); else $('form-error').textContent = 'This letter can’t be edited. It may have expired, or it was written in another browser. Go back to your letters to write a new one.';
    } catch { $('form-error').textContent = 'The letter couldn’t be loaded. Check your connection and reload the page.'; }
  }
}
form.oninput = () => { count(); stash(); };

function filled() {
  const v = values();
  $('form-error').textContent = !v.to ? 'Add who the letter is for.' : !v.body ? 'Write something in the letter first.' : '';
  if (!v.to) form.elements.to.focus(); else if (!v.body) form.elements.body.focus();
  return v.to && v.body ? v : null;
}
form.noValidate = true;
$('preview').onclick = () => {
  const v = filled();
  if (!v) return;
  stash();
  history.pushState(null, '', '#preview');
  play(v, { back: editing ? `#write/${editing}` : '#write' });
};
form.onsubmit = async (e) => {
  e.preventDefault();
  const v = filled(), button = form.querySelector('[type=submit]');
  if (!v || button.disabled) return;
  button.disabled = true;
  try {
    const saved = editing ? await store.update(editing, v) : await store.create(v);
    sessionStorage.removeItem(DRAFT);
    editing = null;
    history.pushState(null, '', '#desk');
    await route();
    shareSheet(saved, v.to, true);
  } catch (err) {
    $('form-error').textContent = /shelf_full/.test(err.message) ? 'All five spots are taken. Delete a letter first; your draft stays here.'
      : /not_found/.test(err.message) ? 'This letter can’t be changed. It may have expired, or it was written in another browser.'
      : 'The letter wasn’t saved. Check your connection and try again.';
  } finally { button.disabled = false; }
};

// ---------- routing ----------

const CUT_LINK = 'This link can’t unlock the letter. Part of it may be missing, so ask for the full link again.';

async function route() {
  const hash = location.hash.slice(1), [page, id, key] = hash.split('/');
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  leaveNight();
  if (hash === 'desk') return desk();
  if (hash === 'write' || hash.startsWith('write/')) return write(hash.slice(6));
  if (hash === 'preview') {
    const d = draft();
    if (d?.to && d.body) return play(d, { back: d.id ? `#write/${d.id}` : '#write' });
    return desk();
  }
  if (page !== 'read') return play(WELCOME);
  if (!id || !key) return notice(CUT_LINK);
  notice('Fetching your letter…');
  const me = visit;
  try {
    const letter = await store.get(id, key);
    if (me !== visit) return;
    if (letter) play(letter); else notice('This letter isn’t here anymore. Letters last three weeks, or the person who sent it may have deleted it.');
  } catch (err) {
    if (me !== visit) return;
    if (err.message === 'locked') notice(CUT_LINK);
    else notice('The letter couldn’t be loaded. Check your connection, then tap to try again.', route);
  }
}

layFabric();
if (!globalThis.crypto?.subtle) console.error('Letters need a secure (https) address to be locked and unlocked.');
addEventListener('popstate', route);
let lastWidth = innerWidth;
addEventListener('resize', () => {
  if (innerWidth === lastWidth) return;
  lastWidth = innerWidth;
  if (!$('desk').hidden) drawYoke($('yoke'), document.documentElement.clientWidth);
});
route();
