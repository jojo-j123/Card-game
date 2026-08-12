# Let's Make More Memories — the Farida & Noha deck, digital edition

The digital version of the physical "Noha card deck". Same colors, typography,
stamps and photo frames — but interactive: spin the roulette, do the mission,
capture the memory, print your completed cards.

## What's inside

| File | Purpose |
|---|---|
| `index.html` | App shell — all screens |
| `styles.css` | Full visual identity (cream paper, condensed titles, stamps…) |
| `data.js` | Every card extracted from the PDF: 56 missions in 6 categories, rules, dares |
| `app.js` | Game logic: roulette, completion, photos, custom missions, print, share |
| `config.js` | How storage and the shared deck are wired |
| `functions/` | Cloudflare Pages Functions: `/api/state` and `/api/photos/:id` |
| `wrangler.jsonc` | Pages config — the `DECK_STATE` KV binding and `DECK_ID` |
| `sw.js` + `manifest.json` + `icon.svg` | PWA: installable + works offline |

## Features

- **Home** — replica of the navy "Let's make MORE MEMORIES" card back, with the
  "This deck belongs to Farida & Noha" plate. First tap on *Yalla!* shows the
  **Before We Start** rules card (approved for chaos).
- **Category selection** — EXPLORE / CONSUME / COMPETE / CHAOS / FOOD /
  NEW MISSIONS, each styled like its printed divider card, plus **Surprise Me**.
- **Roulette** — card-back shuffle with accelerating/decelerating title flash,
  equal odds, completed cards excluded (cards marked *"can be used more than
  once"* stay in the pool).
- **Card view** — faithful replica: category header, red rule, condensed title,
  handwritten `*` steps, dashed photo frame with corner tabs, circular MISSION
  stamp in the category color.
- **Complete Mission** — confetti + sound + celebration, completion date stamped
  on the card, then the memory-photo prompt.
- **Memory photo** — camera or upload, drag to reposition, pinch/slider to zoom,
  auto-cropped into the frame. Stored permanently (IndexedDB) and shown every
  time the card is opened.
- **New Missions** — blank cards 57+ are editable (title / steps / notes) and
  join the deck permanently.
- **Progress** — completed / remaining counts + progress bar; deck browser with
  All / Completed / Remaining filters.
- **Print Completed Cards** — print-ready sheet (4 cards per page) with photos
  and dates; use the browser's *Save as PDF*.
- **Shared deck** — both phones open the same link and see the same progress
  and photos; changes sync within ~45s, or immediately on opening the app.
- **Extras** — dark mode, mute, share card as image, reset progress, random
  dares, PWA install, offline support.

## Data & persistence

The deck is **shared between both phones** and also **works with no signal**.

| | On the device | In the shared deck |
|---|---|---|
| Progress + custom missions | `localStorage` | `/api/state` → Workers KV |
| Memory photos | IndexedDB | `/api/photos/:id` → Workers KV |
| Settings (theme, sound) | `localStorage` | stays local, per phone |

Every change is written to the device first and pushed afterwards, so a
mission completed in a basement is never lost — it syncs when you resurface.
The server **merges by card id** rather than overwriting the whole deck, so
two people playing at the same time can't erase each other's missions;
deletions travel as an explicit `removed` list, and a revision counter (not
device clocks) decides what is newer.

All storage lives in `Store`, `PhotoDB` and `Sync` in `app.js` — nothing else
in the app touches storage directly.

## Run locally

The `/api` routes need Wrangler, so this is the way to run the real thing:

```bash
npx wrangler pages dev . --kv DECK_STATE
```

A plain static server (`npx serve .`) also works — you get the whole deck,
saved on that device, with the shared-deck sync simply switched off.

## Deploy

Live at **https://card-game-72s.pages.dev** — that URL is on a printed QR
code, so it must not change.

It is a Cloudflare Pages project. Pushing to the production branch rebuilds
it in place and the URL stays the same. Pages Functions and the KV binding
are required, which is why Netlify / Vercel / GitHub Pages are no longer
options: without `/functions` the deck would still work, but only on the
phone it was played on.

The one-time Cloudflare setup (already done):

- KV namespace **DECK_STATE** — the id is in `wrangler.jsonc`, which Pages
  reads at build time. The Pages project is named `card-game`; the
  `card-game-72s.pages.dev` domain is just the subdomain it was given.
- Environment variable **DECK_ID** (`farida-noha`) — which deck the data
  belongs to. Change it and you start an empty deck.

## Notes

- The photo/camera features need HTTPS. `pages.dev` provides it.
- The deck is shared by link: anyone who opens the URL sees the same
  missions and photos, and can complete or reset them. There are no accounts.
  Treat the link as the key, and don't post it publicly.
- Nothing is tracked or analysed — the only data stored is the deck itself.
