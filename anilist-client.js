const { createHash } = require('node:crypto');

// All catalogue, account and player metadata requests share this queue.
function createAniListClient({ fetchImpl = (...args) => fetch(...args), now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), intervalMs = 2200,
  cacheMs = 5 * 60_000 } = {}) {
  let queue = Promise.resolve(), nextStart = 0, blockedUntil = 0;
  const pending = new Map(), cache = new Map();
  function resetAt(response, fallback = 60_000) {
    const retry = response.headers.get('retry-after');
    const seconds = retry === null ? NaN : Number(retry);
    const retryAt = Number.isFinite(seconds) ? now() + seconds * 1000 : Date.parse(retry);
    const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
    return Math.max(now() + 1000, Number.isFinite(retryAt) ? retryAt : 0,
      reset > now() ? reset : 0, !Number.isFinite(retryAt) && reset <= now() ? now() + fallback : 0);
  }
  function request(query, variables = {}, token = '') {
    const mutation = /^\s*mutation\b/.test(query);
    const key = createHash('sha256').update(JSON.stringify([query, variables, token])).digest('hex');
    const saved = cache.get(key);
    if (!mutation && saved && saved.expires > now()) return Promise.resolve(structuredClone(saved.data));
    if (!mutation && pending.has(key)) return pending.get(key).then(structuredClone);
    const run = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        while (Math.max(nextStart, blockedUntil) > now()) await sleep(Math.max(nextStart, blockedUntil) - now());
        nextStart = now() + intervalMs;
        const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const response = await fetchImpl('https://graphql.anilist.co', {
          method: 'POST', headers, body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(30_000)
        });
        let payload;
        try { payload = await response.json(); } catch { payload = {}; }
        const message = payload.errors?.[0]?.message || `AniList HTTP ${response.status}`;
        const limited = response.status === 429 || payload.errors?.some(error => error.status === 429) || /too many requests/i.test(message);
        if (limited || response.headers.get('x-ratelimit-remaining') === '0') blockedUntil = Math.max(blockedUntil, resetAt(response));
        if (limited) {
          // A rejected mutation is safe to retry; network failures are never replayed.
          if (attempt < 2) continue;
          throw new Error('AniList je dočasně vytížený. Zkus to prosím později.');
        }
        if (response.ok && !payload.errors && payload.data) {
          if (mutation) cache.clear();
          else {
            cache.set(key, { data: structuredClone(payload.data), expires: now() + cacheMs });
            while (cache.size > 200) cache.delete(cache.keys().next().value);
          }
          return payload.data;
        }
        if (!mutation && attempt < 2 && response.status >= 500) { nextStart = Math.max(nextStart, now() + 3000 * (attempt + 1)); continue; }
        throw new Error(message);
      }
    };
    const result = queue.then(run);
    queue = result.catch(() => {});
    if (mutation) return result;
    pending.set(key, result);
    const cleanup = () => { if (pending.get(key) === result) pending.delete(key); };
    result.then(cleanup, cleanup);
    return result.then(structuredClone);
  }
  return { request };
}
module.exports = { createAniListClient };
