// Single serverless function backing all storage calls for Caption Royale.
// Uses Upstash Redis (connect it via Vercel Marketplace -> Storage -> Redis).
// Works with either the env var names Vercel's Marketplace integration injects
// (KV_REST_API_URL / KV_REST_API_TOKEN) or a direct Upstash connection
// (UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN) — whichever is present.

import { Redis } from '@upstash/redis';

const redis = new Redis({
  url: process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN,
});

// Simple shared-secret gate so randoms can't hammer your Redis quota by
// finding the deployed URL. This is NOT the teacher password from the app —
// it's a separate, low-stakes API guard. Set API_SHARED_SECRET in Vercel's
// project env vars; the frontend sends it on every request automatically.
function isAuthorized(req) {
  const expected = process.env.API_SHARED_SECRET;
  if (!expected) return true; // no secret configured — open (fine for a first deploy)
  const provided = req.headers['x-api-secret'];
  return provided === expected;
}

export default async function handler(req, res) {
  if (!isAuthorized(req)) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  try {
    const action = req.query.action;

    if (req.method === 'GET' && action === 'get') {
      const { key } = req.query;
      if (!key) return res.status(400).json({ error: 'key required' });
      const value = await redis.get(key);
      return res.status(200).json({ value: value === undefined ? null : value });
    }

    if (req.method === 'GET' && action === 'list') {
      const prefix = req.query.prefix || '';
      // SCAN-based key listing. Fine at classroom scale; if this project
      // ever grows to thousands of keys, switch to a Redis SET index instead.
      const keys = [];
      let cursor = 0;
      do {
        const [nextCursor, batch] = await redis.scan(cursor, {
          match: `${prefix}*`,
          count: 200,
        });
        cursor = Number(nextCursor);
        keys.push(...batch);
      } while (cursor !== 0);
      return res.status(200).json({ keys });
    }

    if (req.method === 'POST' && action === 'set') {
      const { key, value } = req.body || {};
      if (!key) return res.status(400).json({ error: 'key required' });
      await redis.set(key, value);
      return res.status(200).json({ ok: true });
    }

    if (req.method === 'DELETE' && action === 'delete') {
      const { key } = req.query;
      if (!key) return res.status(400).json({ error: 'key required' });
      await redis.del(key);
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: 'invalid action/method combination' });
  } catch (e) {
    console.error('kv handler error:', e);
    return res.status(500).json({ error: 'internal error' });
  }
}
