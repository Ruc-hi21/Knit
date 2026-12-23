# Letter

A knitted letter that opens, blooms into a rose, and ends in the stars.

## Run it

    npm run dev

Then open http://localhost:5180. There is nothing to install or build.

Until the database is connected the site runs in preview mode: letters are saved in your own browser and links only open there.

## Turn on sharing (Supabase)

1. Create a free project at https://supabase.com.
2. Open **SQL Editor**, paste all of `supabase/schema.sql`, and run it. To check the hourly clean-up is on, run `select jobname, schedule from cron.job;`, which should list `delete-expired-letters`. If it doesn't, turn on **pg_cron** under Database > Extensions and run the schema again.
3. In the project's API settings, copy the project URL and the **publishable** (or **anon**) key into `js/config.js`. Never use the secret or `service_role` key.
   The key in this file is meant to be public. The database rules, not the key, are what keep letters safe.
4. Reload the site, save a letter, and open its link in a private window.

## Put it online

Upload this folder to any static host, such as Netlify, Vercel, Cloudflare Pages or GitHub Pages. No build step.

## Good to know

- Letters are encrypted in the writer's browser. The database holds only scrambled text and can't open it.
- The full link contains the key. Anyone with it can read the letter, and if every copy is lost along with the writer's browser data, nobody can recover it.
- Encryption needs an `https` address (or `localhost`).
- `_headers` (Netlify, Cloudflare Pages) and `vercel.json` add security headers. GitHub Pages can't use them.
- See "Security" in `logs/project-log.md` for what is and isn't protected.
- Letters are deleted three weeks after they're first saved. Editing doesn't extend that. To change it, edit `21 days` in `supabase/schema.sql` and `LETTER_DAYS` in `js/store.js` before setting up the database.
- The five-letter limit is per browser. Clearing browser data loses access to edit or delete those letters, but their links keep working until they expire.
- There is no spam protection beyond the limit. Add some before promoting the site widely.
- Supabase may pause free projects that go unused, which stops links until you resume the project.

## Files

- `js/scene.js`: envelope, rose and stars (WebGL)
- `js/knit.js`: pixel lettering and knitted patterns
- `js/app.js`: screens and the flow between them
- `js/crypto.js`: locking and unlocking letters
- `js/store.js`: saving and loading letters
