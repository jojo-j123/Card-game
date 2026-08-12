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
- **Extras** — dark mode, mute, share card as image, reset progress, random
  dares, PWA install, offline support.

## Data & persistence

Progress and custom missions: `localStorage`. Photos: IndexedDB (bigger quota).
All storage is isolated in `Store` and `PhotoDB` in `app.js` — to move to
Firebase/Supabase later, re-implement just those two objects; nothing else in
the app touches storage directly.

## Run locally

Any static server works (a plain double-click on `index.html` works too, minus
the service worker):

```bash
npx serve .        # or: python3 -m http.server
```

## Deploy (pick one)

**Netlify (easiest):** go to https://app.netlify.com/drop and drag this folder
onto the page. Done — you get a URL immediately.

**Vercel:** `npm i -g vercel && vercel` from this folder, accept defaults.

**GitHub Pages:** push this folder to a repo → Settings → Pages → deploy from
branch → root. URL: `https://<user>.github.io/<repo>/`.

Then make a QR code from the URL (any generator, e.g. the one built into
Chrome's share menu) — scanning it opens the game instantly, and it can be
installed to the home screen like a native app.

## Notes

- The photo/camera features need HTTPS (all three hosts above provide it).
- Everything is stored on the device — no accounts, no backend, no tracking.
