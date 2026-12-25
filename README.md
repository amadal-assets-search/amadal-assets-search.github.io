# Amadal Assets Search

A search page for short-form video: paste a line of script in Darija, Arabic, French or English and get icons, people illustrations, photos, clips and sounds with their licences, then arrange them on a scene board that exports a shot list (CSV), credits and a project file.

Live: https://amadal-assets-search.github.io/

## Run it

Needs Node 22 or newer.

```sh
npm ci
npm run dev        # local site
npm test           # unit tests
npm run build      # catalogue, type check, build, leak check
npm run e2e        # browser tests against the build (set CHROME_PATH to use an installed Chrome)
```

`src/nlp/concepts.txt` is the hand-written list of ideas. Edit it, then run `npm run catalog`.

## Where results come from

| Source | How it works |
| --- | --- |
| Tabler Icons | Bundled at build time. Works offline after the page has loaded. |
| Open Peeps | People illustrations rendered at build time. |
| Wikimedia Commons | Asked directly from the browser: video, photos, drawings, audio. |
| Openverse | Asked directly from the browser: photos, illustrations, music and sound effects, including Freesound previews. Visitors without an account get about ten searches a day, so each search asks it once. |
| Your own files | Read in the browser and never uploaded. |
| Freesound and Pixabay directly | Off until the private backend below is running. |
| Other sites | Plain links that open a search in a new tab. |

Script text stays in the browser. Only the short keywords shown on screen are sent to a source. Sentences and Arabic text are kept out of the address bar too: only short keywords can appear in a link.

## How results are chosen

`src/nlp/plan.ts` turns the text into a few visual ideas, `src/engine.ts` asks the sources, and `src/rank.ts` orders what comes back by how well each title, tag and description covers the idea. A source's own order only breaks ties. Weak matches are shown under a divider instead of being removed.

## Search inside your own pictures (experimental)

In the Local tab, a person can turn on a picture model (CLIP, about 157 MB, downloaded once from Hugging Face after a click). It runs on their computer and matches keywords with photos and with frames taken from videos. File names, folders and pictures are never sent anywhere. The vectors stay in the browser, and one button deletes them with the model.

## Private backend (optional)

`worker/` is a Cloudflare Worker that keeps the provider keys. It is not part of the site build. Only the owner can use it, after signing in with GitHub.

1. Create a GitHub OAuth app with the callback `https://<your-worker>/auth/callback`.
2. In `worker/`, run `npx wrangler deploy`. Without a terminal, create a Worker in the Cloudflare dashboard, paste `worker/worker.js` into its editor and add `ALLOWED_ORIGIN` as a variable. After changing `worker/src`, run `npm run worker` to rebuild that file.
3. Add each secret with `npx wrangler secret put NAME`: `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `OWNER_GITHUB_ID` (the numeric id), and either or both of `FREESOUND_API_KEY` and `PIXABAY_API_KEY`. `SESSION_SECRET` (a long random value) is optional.
4. Put the Worker address in `public/config.json` as `backendUrl`, and add it to `connect-src` in `index.html`.

Never put a key in this repository, in `config.json` or in GitHub Actions. Freesound's free API is for non-commercial use: set `COMMERCIAL_MODE` to `"true"` in `wrangler.toml` to switch it off for client work. The Worker returns Freesound previews and links to the original; it does not download originals.

## Licences

The code has no open licence yet. Bundled third-party work is listed in [THIRD-PARTY.txt](public/THIRD-PARTY.txt). Every result keeps the licence reported by its source. Check it on the source page before you publish: a source can be wrong.

## Undo a release

This site has its own repository and deployment, so nothing here affects any other site.

- Bring back an earlier version: open Actions, choose the last good Deploy run and re-run all its jobs, or revert the commit and push.
- Take the site down: Settings, Pages, Unpublish site.
