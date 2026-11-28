const assert = require('node:assert/strict');
const { createAniListClient } = require('../anilist-client');
function fixture(responses = []) {
  let time = 100_000;
  const calls = [], waits = [];
  const client = createAniListClient({ now: () => time, sleep: async ms => { waits.push(ms); time += ms; }, fetchImpl: async (_url, options) => {
    calls.push({ time, ...JSON.parse(options.body), token: options.headers.Authorization });
    const response = responses.shift() || {};
    return { status: response.status || 200, ok: !response.status || response.status === 200,
      headers: new Headers(response.headers || {}), json: async () => response.payload || { data: { value: calls.length } } };
  } });
  return { client, calls, waits, advance: ms => { time += ms; } };
}
(async () => {
  let f = fixture();
  const values = await Promise.all(Array.from({ length: 15 }, () => f.client.request('query { Media { id } }')));
  assert.equal(f.calls.length, 1);
  values[0].value = 99;
  assert.equal((await f.client.request('query { Media { id } }')).value, 1);
  await Promise.all([f.client.request('query A'), f.client.request('query B'), f.client.request('query C')]);
  assert.deepEqual(f.calls.map(c => c.time), [100000, 102200, 104400, 106600]);
  console.log('PASS deduplication, cache isolation and shared pacing');
  f = fixture([{ status: 429, headers: { 'Retry-After': '30', 'X-RateLimit-Reset': '145' }, payload: { errors: [{ message: 'Too Many Requests.' }] } }]);
  await Promise.all([f.client.request('query A'), f.client.request('query B')]);
  assert.deepEqual(f.calls.map(c => c.time), [100000, 145000, 147200]);
  console.log('PASS 429 retries wait for both headers and block all queued requests');
  f = fixture([{ headers: { 'X-RateLimit-Remaining': '0', 'X-RateLimit-Reset': '160' } }]);
  await f.client.request('query A'); await f.client.request('query B');
  assert.equal(f.calls[1].time, 160000);
  console.log('PASS exhausted quota pauses before another request');
  f = fixture(Array.from({ length: 3 }, () => ({ status: 429 })));
  await assert.rejects(f.client.request('query A'), /dočasně/);
  assert.equal(f.calls.length, 3);
  await f.client.request('query B');
  assert.equal(f.calls[3].time, 280000);
  console.log('PASS bounded retries, default cooldown and queue recovery');
  f = fixture();
  await f.client.request('query A', {}, 'one'); await f.client.request('query A', {}, 'two');
  await f.client.request('mutation { SaveMediaListEntry { id } }', {}, 'one');
  await f.client.request('query A', {}, 'one');
  assert.equal(f.calls.length, 4);
  console.log('PASS account isolation and mutation invalidation');
  f.advance(300001); await f.client.request('query A', {}, 'one'); assert.equal(f.calls.length, 5);
  console.log('PASS cache expiry');
  f = fixture([{ status: 500 }]);
  await assert.rejects(f.client.request('mutation { ToggleFavourite { id } }'), /500/);
  assert.equal(f.calls.length, 1);
  await f.client.request('query A'); assert.equal(f.calls.length, 2);
  console.log('PASS mutations are not replayed after server failures and failures do not stall queue');
})().catch(error => { console.error(error); process.exitCode = 1; });
