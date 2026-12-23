# Project log: Letter

How this project was built, how it fits together, and the data structures and algorithms (DSA) inside it. Written 24 December 2026.

**Contents**

1. [What it does](#1-what-it-does)
2. [Decisions we made](#2-decisions-we-made)
3. [Build steps, in order](#3-build-steps-in-order)
4. [System design](#4-system-design)
5. [How the animation works](#5-how-the-animation-works)
6. [DSA used](#6-dsa-used)
7. [Bugs we hit and what they teach](#7-bugs-we-hit-and-what-they-teach)
8. [What was tested, and what wasn't](#8-what-was-tested-and-what-wasnt)
9. [Known limits](#9-known-limits)
10. [Suggested reading order](#10-suggested-reading-order)
11. [Small glossary](#11-small-glossary)
12. [Security](#12-security)

---

## 1. What it does

- A reader opens a link, sees a knitted envelope, taps it, and reads the letter.
- The envelope then unravels into a rose, and the rose scatters into stars.
- A writer can keep up to five letters, edit or delete them, and share each by link.

The central idea: **everything in the night scene is made of the same small V-shaped knit stitch.** The envelope, rose and stars are not three drawings. They are three arrangements of one set of stitches, so one can turn into the next.

## 2. Decisions we made

| Question | Choice | Why |
|---|---|---|
| When is the letter read? | After the envelope opens, before the rose | Long letters stay comfortable to read |
| How are letters stored? | Online database, short links, no login | Nothing stands between a person and writing |
| Mood | Cream wool by day, dark at night | Cozy writing screens, dramatic letter scene |
| Texture | Knit stitches instead of code characters | Matches the woolly feel you wanted |
| Framework | None: plain HTML, CSS and JavaScript | Three screens don't need one, and there is no build step |
| Graphics | WebGL2 for the scene, Canvas 2D for the desk | The scene moves about 12,000 pieces per frame; the desk is a still picture |

## 3. Build steps, in order

1. **Asked questions** about reading, storage, mood and texture.
2. **Storage.** Wrote the database (`supabase/schema.sql`) and one storage layer (`js/store.js`) that works with or without it.
3. **Day screens.** Drew a single stitch, then used it for the page background, the "WRITE A LETTER" band and the small envelopes (`js/knit.js`).
4. **Night scene.** Generated the envelope and rose as lists of stitches, then the movement between them (`js/scene.js`).
5. **Connected it.** Screens, buttons, forms and links (`js/app.js`).
6. **Looked at it and fixed it.** See section 7.
7. **Added end-to-end encryption** and page hardening after a security review. See section 12.
8. **Added a three-week lifetime** for letters.
9. **Tested** at desktop and phone sizes, and against a local Postgres database.
10. **Wrote** the README and this log.

## 4. System design

### The big picture

```
 Writer's browser                                     Reader's browser
 +---------------------------+                        +------------------+
 | index.html + style.css    |                        | same site,       |
 |                           |                        | opened with      |
 | app.js   screens, routing |                        | #read/<id>/<key> |
 |  |-- knit.js   day art    |                        +--------+---------+
 |  |-- scene.js  night art  |                                 |
 |  '-- store.js  save/load  |                                 | get_letter(id)
 |       '-- crypto.js  lock |                                 | (key is not sent)
 +-----------+---------------+                                 |
             | create / list / update / delete (locked boxes)   |
             v                                                 v
       +-------------------------------------------------------------+
       | Supabase: 5 public functions -> letters table (locked away)  |
       +-------------------------------------------------------------+
```

There is no server of our own. The site is static files, and the browser talks to the database directly. That is only safe because the database enforces the rules itself.

`serve.mjs` is just a small local server for previewing on your computer.

### What each file is responsible for

| File | Job |
|---|---|
| `index.html` | All three screens and two dialogs. JavaScript shows one screen at a time |
| `style.css` | Colours, felt patches, clothesline, phone layout |
| `js/app.js` | Which screen to show, button actions, the order of the letter's story |
| `js/knit.js` | Flat knitting: pixel font and patterns |
| `js/scene.js` | The envelope, rose, stars and the movement between them |
| `js/store.js` | Save, load, edit, delete. The rest of the app never knows where letters live |
| `js/crypto.js` | Locks letters before saving and unlocks them after loading |
| `js/config.js` | Database address and public key |
| `supabase/schema.sql` | Table, rules and functions |

### Screens and addresses

| Address | What shows |
|---|---|
| `/` | The welcome letter |
| `#read/abc123/<key>` | A shared letter |
| `#desk` | Your letters |
| `#write` | A new letter |
| `#write/abc123` | Editing a letter |
| `#preview` | Previewing before saving |

`route()` in `app.js` reads the address and picks the screen. It runs on page load and whenever the address changes, so the Back button works.

### One interface, two storage backends

`store.js` has two objects, `remote` and `local`, with the same five methods: `list`, `get`, `create`, `update`, `remove`. If `config.js` is empty it uses `local` (your browser's localStorage). Otherwise it uses `remote` (Supabase). This is often called the **adapter pattern**.

### The database

One table, `letters`:

| Column | Meaning |
|---|---|
| `id` | Random 10-character code used in the link |
| `owner_hash` | Fingerprint of the writer's owner token |
| `box` | The encrypted letter, including both names |
| `created_at` | Used to keep the shelf in order |
| `expires_at` | 21 days after the first save. Editing doesn't move it |

### How letters expire (TTL)

TTL means "time to live". Two things work together:

1. **Reads ignore expired rows.** Every function checks `expires_at > now()`, so a letter stops opening the moment its time is up.
2. **Expired rows are deleted.** An hourly job (`pg_cron`) removes them. Saving any new letter also clears them, as a backup.

The first makes expiry exact, and the second makes it real: the encrypted letter doesn't stay in the table. An index on `expires_at` lets the clean-up find old rows without scanning the whole table.

### Knowing who owns a letter without a login

1. The first time it needs one, your browser makes a random master secret and keeps it in localStorage. It is never sent anywhere.
2. An **owner token** is derived from it, and sent when you create, list, edit or delete.
3. The database stores only the token's SHA-256 hash.
4. An edit goes through only if the hash of the token you send matches the letter's `owner_hash`.

So **the link lets people read, and the owner token lets you change**. Sharing a link never shares the token.

### Why strangers can't browse letters

- Visitors have no permission to touch the table at all.
- They can only call five functions. `get_letter` needs an exact id. `list_letters` needs an owner token and returns only that owner's letters.
- Ids contain 56 random bits, so guessing one isn't practical.

### The five-letter limit

The button disappears at five, but that alone could be bypassed. The real check is inside `create_letter`. It takes a lock for that owner first, so two saves at the same moment can't both see "4 letters" and end up with six. That situation is called a **race condition**.

### Sharing, step by step

```
Save letter -> filled() checks the form -> store.create()
  -> browser encrypts the letter
  -> database: hash token, lock owner, count < 5, insert box, return id
  -> app builds link  https://your-site/#read/<id>/<key>
Reader opens link -> route() -> store.get(id, key) fetches the box
  -> browser decrypts it -> play(letter)
```

## 5. How the animation works

### A stitch is 12 numbers

Position (3), sideways direction (3), upward direction (3) and colour (3). The two directions let a stitch lie on any surface, facing any way, which is why the rose has real depth.

Two more are added when drawing: how star-like it is, and a random seed for twinkle.

### Real numbers

| Thing | Stitches |
|---|---|
| Envelope (example name: Maya) | 7,510: back 3,328, front 2,966, flap 960, seal 256 |
| Rose | 10,732 |
| Drifting petals | 1,144 (26 petals of 44) |
| Dust specks and backlight | 71 |
| **Drawn every frame** | **11,947** |

The envelope has fewer stitches than the rose, so some envelope stitches get invisible twins. Then both lists have the same length, and stitch `i` in one becomes stitch `i` in the other.

### Five sliders run the whole story

The scene's state is five numbers that go from 0 to 1:

| Slider | Effect |
|---|---|
| `split` | The heart breaks |
| `open` | The flap turns |
| `drop` | The envelope moves down to make room for the letter |
| `bloom` | Envelope becomes rose |
| `stars` | Rose becomes stars |

Every frame does this:

```
step():  move the active sliders forward
draw():  for each stitch
             work out its envelope position
             blend toward its rose position    (bloom)
             blend toward its star position    (stars)
         send all stitches to the graphics card and draw them together
```

### Why it looks like yarn unravelling

- Both lists are sorted by height, so stitches that are close in one list start and land near each other.
- Stitches leave one after another according to their place in the list, not all at once.
- Halfway through, each is pulled toward a looping path. Neighbours follow almost the same path, so they look like one strand.

### The paper sits *inside* the envelope

The letter is normal HTML, so the text is sharp, scrollable and readable by screen readers. `pocket()` works out where the envelope's opening is on screen, and CSS cuts the paper to that V shape.

## 6. DSA used

`n` is the number of stitches.

### Data structures

| Structure | Where | Why this one |
|---|---|---|
| **Typed array** (`Float32Array`) | `scene.js`, all stitch data | Numbers sit side by side in memory, and it can be sent straight to the graphics card |
| **Flat array with stride** | `env`, `ros`, `star`, `data` | Stitch `i` starts at `i * 12`. No objects to create each frame |
| **Hash map** (`Map`) | `drawYoke` | Key `"col,row"` gives a colour, so "is this stitch part of a letter?" is O(1) |
| **Hash set** (`Set`) | `buildEnvelope` | Same idea for the knitted name |
| **Bitmap** | `FONT` in `knit.js` | Each letter is 7 rows of 5 bits, stored as 14 hex characters |
| **List of active tweens** | `Scene.tweens` | Running slider changes. Finished ones are filtered out |
| **B-tree index** | `letters_owner` and the `id` primary key in SQL | Finds rows in O(log m) for `m` letters, without scanning the table |

### Algorithms

| Algorithm | Where | Cost |
|---|---|---|
| **Sorting** by height | end of `buildEnvelope` and `buildRose` | O(n log n), when built |
| **Linear interpolation** (lerp) | `draw()` | O(1) per value |
| **Smoothstep easing**: `t*t*(3-2t)` | movement everywhere | O(1). Gentle start and stop |
| **Staggered timing** | `t1` and `t2` in `draw()` | O(1) per stitch |
| **Index resampling** | `fill` in `reset()` | O(n). Stretches the shorter list to match the longer |
| **Bit masking** | `letterStitches` | O(35) per character |
| **Seeded random numbers** (Mulberry32) | `rng()` | O(1). Same seed, same pattern each time |
| **Parametric surface sampling** | `buildRose` | O(stitches). A formula gives a 3D point; steps shrink or grow to keep stitches evenly sized |
| **Numerical derivative + cross product** | `buildRose`, `put` | O(1) per stitch. Finds which way the petal faces, for lighting |
| **Implicit shape test** | heart seal | O(grid cells). Keep points where `(x²+y²-1)³ - x²y³ <= 0` |
| **Prefix sums** | constellation `path` | O(k) running distance along the heart |
| **Lookup by distance** | constellation `heart(k)` | O(k) linear scan per star. See the exercise below |
| **2D/3D rotation** | flap, seal, petals, camera | O(1) per stitch |
| **Depth buffer** | graphics card | Hides what's behind, without sorting stitches every frame |
| **Distance to a line segment** | stitch shader | O(1) per pixel. This is what draws each leg of the V |
| **SHA-256 hashing** | `letter_owner` in SQL | Protects the owner token |
| **AES-256-GCM encryption** | `crypto.js` | O(length). Hides the letter and detects changes |
| **HKDF key derivation** | `crypto.js` | O(1). Many separate keys from one secret |

### Three worth understanding properly

**1. Staggered timing**

```js
t1 = smooth(clamp(bloom * 2.6 - ord * 1.6))   // ord = i / n, from 0 to 1
```

- The first stitch (`ord = 0`) starts at once and finishes when `bloom` is about 0.38.
- The last (`ord = 1`) doesn't start until `bloom` is about 0.62, and finishes at 1.

One slider therefore gives every stitch its own schedule, with no timers.

**2. Reading a letter from bits**

`A` is stored as `0E11111F111111`. Split it into pairs and write each in binary:

```
0E  01110   .###.
11  10001   #...#
11  10001   #...#
1F  11111   #####
11  10001   #...#
11  10001   #...#
11  10001   #...#
```

`bits & (16 >> c)` asks whether column `c` is filled.

**3. Evenly spaced stars with prefix sums**

The first heart had bunched-up stars, because equal steps in the formula aren't equal distances on the curve. The fix:

1. Walk the curve in 600 tiny steps, storing the running total distance.
2. For star `k` of 14, find the first point whose total reaches `k/14` of the full length.

*Exercise:* the totals only ever increase, so the scan in step 2 could be a **binary search**, O(log k). With 600 points built rarely it makes no visible difference, which is why the simpler version stayed.

### Overall cost

- **Each frame:** O(n) time. In the desktop browser we measured 2 to 5 ms; 60 frames per second allows about 16 ms.
- **Memory:** O(n). About 670 KB is sent to the graphics card per frame.
- **Drawing:** two draw calls for nearly 12,000 pieces, using **instancing** (describe one stitch, draw it many times).

## 7. Bugs we hit and what they teach

| What we saw | Cause | Fix |
|---|---|---|
| Stars were tiny dots | The glow filled only the middle of each sprite | Made the sprites larger |
| Black trails behind moving stitches | The depth buffer wasn't cleared, because depth writing was still off from the previous frame | Turn depth writing on before clearing |
| Paper wider than the envelope | Its width was fixed | Take the width from the envelope's size on screen |
| Flap shadow stayed after opening | The shadow was baked into the stitch colour | Store it separately and fade it with `open` |
| Bunched constellation stars | Equal formula steps, unequal distances | Prefix sums, as above |
| Animation at about 1 frame per second in testing | Not our code: the hidden preview was being slowed down | Measured before "optimising" anything |

The last one is the most useful habit here: **measure before you fix**.

One pattern worth copying is the `visit` counter in `app.js`. Each time a letter starts, the number goes up. After every wait, the code checks that its number is still current, and stops if you've moved to another screen. That prevents old animations from finishing on top of new ones.

## 8. What was tested, and what wasn't

**Tested**

- The full letter at desktop and phone sizes in the built-in browser.
- Writing, saving, editing, deleting, the five-letter limit, and a missing letter.
- `schema.sql` in a local Postgres engine: a sixth letter is refused, the table can't be read directly, and another owner can't list or edit.
- Expiry: letters get exactly 21 days, editing doesn't extend it, expired ones can't be read, listed or edited, and saving a new letter deletes them.
- Encryption: wrong key, altered letter and cut-off link are all refused; an edited letter keeps its link.
- A full dump of the test database and every request sent to it, searched for the letter's words, names and key. None were found.
- The site against that local database, including Hindi text and letters containing HTML.

**Not tested**

- A real Supabase project, real hosting, or a real phone. That includes the hourly clean-up job, which needs Supabase's `pg_cron`.
- The reduced-motion version and the fallback for browsers without WebGL2. Both are written but haven't been run.
- There are no automated tests in the project.

## 9. Known limits

- Anyone with the full link can read that letter.
- Clearing browser data loses the master secret, and with it the ability to edit or delete.
- The limit is per browser, so it isn't spam protection.
- If you upload the whole folder to a host, this log becomes public too. It contains no secrets, but you can leave `logs/` out.

## 10. Suggested reading order

1. `js/store.js`: short, and shows the adapter idea. Then `js/crypto.js`, which it relies on.
2. `js/knit.js`: `letterStitches`, then `drawChart`.
3. `js/app.js`: start at `route()`, then `play()`.
4. `supabase/schema.sql`: `create_letter` first.
5. `js/scene.js`: `buildEnvelope`, `step`, `draw`. Leave `buildRose` for last, since it has the most maths.

**Safe things to change while learning**

- `WELCOME` in `app.js`: the welcome letter.
- `YARN` in `knit.js`: the desk's colours.
- `BERRY` and `GREEN` in `scene.js`: the heart and leaf colours.
- The `6` in `scene.to({ bloom: 1 }, 6)` in `app.js`: how many seconds blooming takes.

## 11. Small glossary

- **Shader:** a small program that runs on the graphics card.
- **Tween:** moving a value smoothly from one number to another over time.
- **Hash:** a one-way fingerprint of some data.
- **RPC:** calling a function that lives on another machine, here the database.
- **Static site:** plain files, with no server program of your own.
- **Interpolation:** finding values in between two known ones.

## 12. Security

### Why encryption, not bcrypt or hashing

| Tool | Can it be reversed? | Right for |
|---|---|---|
| Hashing (SHA-256) | No | Checking something matches without storing it. Used for owner tokens |
| bcrypt | No, and slow on purpose | Passwords people choose |
| **Encryption (AES-GCM)** | **Yes, with the key** | Content someone must read later, like a letter |

A hashed letter could never be read again, even by the person it was written for.

### How a letter is locked

```
master secret (random, stays in the writer's browser)
   |-- HKDF "owner"          -> owner token -> database stores its hash
   '-- HKDF "letter" + salt  -> letter key  -> goes only into the link

letter + padding --AES-256-GCM(letter key, new random IV)--> box --> database
```

- **Salt:** random per letter, so every letter has a different key.
- **IV:** random for every save. Reusing one with the same key would break AES-GCM.
- **Padding:** rounds the size up to a multiple of 1,024 bytes, so length gives little away.
- **GCM tag:** if anyone alters the box, unlocking fails instead of showing changed text.
- **The `#`:** browsers don't send what follows it to the server, so neither the host nor the database receives the key.

### What each party can see

| Who | Can see | Can't see |
|---|---|---|
| Database owner or Supabase | Number of letters, times, rough size, which letters share an owner, visitor IP addresses | Words, names, keys |
| Website host | Visitor IP addresses | Words, names, letter ids, keys |
| Someone with the full link | That letter | Other letters; can't edit it |
| Someone using the writer's browser profile | Everything on that shelf | - |

### Protections in place

- The page runs only its own scripts and can connect only to itself and Supabase (Content Security Policy).
- Letter text is always inserted as text, never as HTML.
- The database refuses anything that isn't shaped like an encrypted box.
- Other sites can't show this one in a frame, on hosts that support the header files.

### Still open

1. **You have to trust the site's code.** Whoever controls the hosting could publish a changed version that leaks letters. This is true of every encrypted website. Protect the GitHub, hosting and Supabase accounts with two-factor sign-in.
2. **No spam protection.** A script can make new owners and fill the database. Add rate limiting or a CAPTCHA before promoting the site.
3. **No moderation.** Because you can't read letters, you can't screen abusive ones. You can still delete a reported one: its id is the middle part of the link.
4. **Links travel through chat apps.** The app you send it with can see the full link, and so can synced browser history.
5. **Copies can outlive a letter.** Expiry removes it from the table, but a reader may have a screenshot, and database backups can hold the encrypted copy a while longer.
6. **Google Fonts** sees visitors' IP addresses. Hosting the font files yourself removes that.
7. **Old versions.** Someone controlling the database could restore an earlier version of an edited letter, though not read or forge one.
