/* ============================================================
   /api/state — the shared deck.

   GET  -> { completed, custom, removed, rev, updatedAt }
   PUT  -> merges the caller's changes in and returns the result.

   The deck is shared by two people on two phones, so a whole-state
   "last write wins" would let one phone erase the other's mission the
   moment it came back online. Instead the server MERGES per card id:

     - completed / custom entries from the client are unioned in
     - ids listed in `removed` are deleted afterwards (undo, delete mission)
     - `replace: true` overwrites everything (used by Reset progress)

   `epoch` is what makes Reset stick. Merging alone can't clear a deck:
   the other phone still has every completed card in its own storage and
   would simply merge them back on its next sync. So a reset bumps the
   epoch, and any client still on an older epoch has its payload ignored
   and is handed the empty deck to adopt instead. Without this, Reset
   appears to work and then quietly undoes itself.

   Every response carries the authoritative state and a `rev` counter, and
   the client adopts it verbatim. `rev` replaces the old client-clock
   timestamp so two devices with skewed clocks can't confuse each other.

   KV has no transactions, so two PUTs landing in the same instant can
   still drop one of them. With a two-person deck that is vanishingly
   rare, and the next sync reconciles it.
   ============================================================ */

import { json, stateKey, sanitizeMap, validCardId } from '../_shared.js';

const EMPTY = { completed: {}, custom: {}, rev: 0, epoch: 0, updatedAt: 0 };

async function readState(env) {
  const raw = await env.DECK_STATE.get(stateKey(env), 'json');
  if (!raw) return { ...EMPTY };
  return {
    completed: sanitizeMap(raw.completed),
    custom: sanitizeMap(raw.custom),
    rev: Number(raw.rev) || 0,
    epoch: Number(raw.epoch) || 0,
    updatedAt: Number(raw.updatedAt) || 0
  };
}

export async function onRequestGet({ env }) {
  try {
    return json(await readState(env));
  } catch (e) {
    return json({ error: 'read failed' }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }

  try {
    const current = await readState(env);
    const incomingCompleted = sanitizeMap(body.completed);
    const incomingCustom = sanitizeMap(body.custom);

    let completed, custom, epoch = current.epoch;
    if (body.replace) {
      /* Reset. Bump the epoch so the other phone's copy is retired too. */
      completed = incomingCompleted;
      custom = incomingCustom;
      epoch = current.epoch + 1;
    } else if ((Number(body.epoch) || 0) < current.epoch) {
      /* This client hasn't seen the reset yet — its cards are from the
         deck that was thrown away. Keep the current state and let it
         adopt the answer rather than merging the old deck back in. */
      completed = current.completed;
      custom = current.custom;
    } else {
      completed = { ...current.completed, ...incomingCompleted };
      custom = { ...current.custom, ...incomingCustom };
      const removed = Array.isArray(body.removed) ? body.removed : [];
      for (const id of removed) {
        if (!validCardId(id)) continue;
        delete completed[id];
        delete custom[id];
      }
    }

    const next = {
      completed,
      custom,
      rev: current.rev + 1,
      epoch,
      updatedAt: Date.now()
    };
    await env.DECK_STATE.put(stateKey(env), JSON.stringify(next));
    return json(next);
  } catch (e) {
    return json({ error: 'write failed' }, 500);
  }
}
