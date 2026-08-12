/* ============================================================
   SHARED DECK SYNC

   This app is deployed on Cloudflare Pages. Shared progress,
   custom missions, and uploaded memory photos are handled by
   Pages Functions in /functions:

   - /api/state stores completed/custom mission data in Workers KV.
   - /api/photos/:id stores cropped mission photos in Workers KV.

   Local browser storage remains a fallback while offline, but the
   deployed HTTPS link is the shared source of truth.
   ============================================================ */
