/* ============================================================
   /api/photos/:id — the memory photo for one card.

   GET    -> the JPEG (immutable; the app cache-busts with ?v=<version>)
   PUT    -> store the cropped JPEG produced by the photo editor
   DELETE -> remove it (undo a mission, delete a custom mission, reset)

   Photos also live in the device's IndexedDB, so this endpoint is what
   makes them visible on the *other* person's phone, not the only copy.
   ============================================================ */

import { json, photoKey, validCardId } from '../../_shared.js';

/* The editor exports a 1000x700 JPEG at quality .85 — around 150 KB.
   5 MB leaves plenty of headroom and keeps a bad request from filling KV. */
const MAX_BYTES = 5 * 1024 * 1024;

export async function onRequestGet({ params, env }) {
  if (!validCardId(params.id)) return json({ error: 'bad id' }, 400);
  try {
    const body = await env.DECK_STATE.get(photoKey(env, params.id), 'arrayBuffer');
    if (!body) return json({ error: 'not found' }, 404);
    return new Response(body, {
      headers: {
        'Content-Type': 'image/jpeg',
        /* the ?v= version in the URL changes whenever the photo does */
        'Cache-Control': 'public, max-age=31536000, immutable'
      }
    });
  } catch (e) {
    return json({ error: 'read failed' }, 500);
  }
}

export async function onRequestPut({ params, request, env }) {
  if (!validCardId(params.id)) return json({ error: 'bad id' }, 400);
  try {
    const bytes = await request.arrayBuffer();
    if (!bytes.byteLength) return json({ error: 'empty body' }, 400);
    if (bytes.byteLength > MAX_BYTES) return json({ error: 'too large' }, 413);
    await env.DECK_STATE.put(photoKey(env, params.id), bytes);
    return json({ ok: true, bytes: bytes.byteLength });
  } catch (e) {
    return json({ error: 'write failed' }, 500);
  }
}

export async function onRequestDelete({ params, env }) {
  if (!validCardId(params.id)) return json({ error: 'bad id' }, 400);
  try {
    await env.DECK_STATE.delete(photoKey(env, params.id));
    return json({ ok: true });
  } catch (e) {
    return json({ error: 'delete failed' }, 500);
  }
}
