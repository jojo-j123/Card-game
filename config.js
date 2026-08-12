/* ============================================================
   SHARED DECK — how storage is wired

   Deployed on Cloudflare Pages at https://card-game-72s.pages.dev
   (this URL is printed on a QR code — keep it).

   Pages Functions in /functions back two endpoints, both stored in
   the Workers KV namespace bound as DECK_STATE:

   - /api/state         completed missions + custom missions (merged
                        per card id, so two phones can't erase each
                        other; see functions/api/state.js)
   - /api/photos/:id    the cropped memory photos

   Every change is written to the device first (localStorage for
   progress, IndexedDB for photos) and synced up afterwards, so the
   deck keeps working with no signal and photos are never lost to a
   failed upload — they upload on the next sync instead.

   Opened straight from a file:// path, sync switches off entirely and
   the deck runs purely on-device.
   ============================================================ */
