// Contract of functions/v1/administracion-calle7/[[key]].js with an in-memory KV. Run: npm run test:functions
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { onRequest } from '../../functions/v1/administracion-calle7/[[key]].js';

const BUILDING = { towers: [{ name: 'Torre única', floors: 7 }], owners: { 'P1-D1': 'Ana' } };

class MemoryKV {
  values = new Map();
  async get(key) {
    return this.values.get(key) ?? null;
  }
  async put(key, value) {
    this.values.set(key, value);
  }
}

describe('administracion-calle7 persistence API', () => {
  let kv;

  // Same params shape as Pages: the [[key]] catch-all gives the path segments as an array
  const call = (method, path, body, headers = {}) =>
    onRequest({
      request: new Request(`https://shell.test/v1/administracion-calle7/${path}`, { method, body, headers }),
      params: { key: path.split('/').filter(Boolean) },
      env: { CALLE7_DATA: kv },
    });
  const putJson = (path, value) =>
    call('PUT', path, JSON.stringify(value), { 'Content-Type': 'application/json' });

  beforeEach(() => {
    kv = new MemoryKV();
  });

  it('GET without data returns 404 with no body', async () => {
    const response = await call('GET', 'building');

    assert.equal(response.status, 404);
    assert.equal(await response.text(), '');
  });

  it('PUT stores the JSON (204) and GET returns the same JSON, uncached', async () => {
    const put = await putJson('building', BUILDING);
    assert.equal(put.status, 204);

    const get = await call('GET', 'building');
    assert.equal(get.status, 200);
    assert.equal(get.headers.get('Content-Type'), 'application/json');
    assert.equal(get.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await get.json(), BUILDING);
  });

  it('keeps building and history apart, under their own KV keys', async () => {
    await putJson('history', [{ at: '2026-12-16', event: 'pago' }]);

    assert.deepEqual([...kv.values.keys()], ['history']);
    assert.equal((await call('GET', 'building')).status, 404);
  });

  it('PUT with a non-JSON body returns 400 and stores nothing', async () => {
    for (const body of ['no es json', '', '{"a":']) {
      assert.equal((await call('PUT', 'building', body, { 'Content-Type': 'application/json' })).status, 400);
    }
    assert.equal(kv.values.size, 0);
  });

  it('PUT over 1 MB returns 413, whatever Content-Length says', async () => {
    const big = JSON.stringify({ data: 'x'.repeat(1024 * 1024) });

    assert.equal((await call('PUT', 'building', big)).status, 413);
    assert.equal((await call('PUT', 'building', '{}', { 'Content-Length': String(2 * 1024 * 1024) })).status, 413);
    assert.equal(kv.values.size, 0);
  });

  it('any other key returns 404, for every method', async () => {
    for (const path of ['owners', 'building/extra', '']) {
      assert.equal((await call('GET', path)).status, 404);
      assert.equal((await putJson(path, {})).status, 404);
    }
    assert.equal(kv.values.size, 0);
  });

  it('opening the URL in the browser returns 404 without the data; fetch() still gets it', async () => {
    await putJson('building', BUILDING);

    for (const dest of ['document', 'iframe', 'embed', 'object']) {
      const response = await call('GET', 'building', undefined, { 'Sec-Fetch-Dest': dest, 'Sec-Fetch-Mode': 'navigate' });
      assert.equal(response.status, 404);
      assert.equal(await response.text(), '');
    }

    const fromApp = await call('GET', 'building', undefined, { 'Sec-Fetch-Dest': 'empty', 'Sec-Fetch-Mode': 'cors' });
    assert.equal(fromApp.status, 200);
    assert.deepEqual(await fromApp.json(), BUILDING);
  });

  it('PUT over the per-client write limit returns 429 and stores nothing; GET is not limited', async () => {
    const keys = [];
    const limiter = { limit: async ({ key }) => (keys.push(key), { success: false }) };
    const request = (method, body) =>
      new Request('https://shell.test/v1/administracion-calle7/building', {
        method,
        body,
        headers: { 'CF-Connecting-IP': '203.0.113.7' },
      });
    const env = { CALLE7_DATA: kv, CALLE7_WRITES: limiter };

    const put = await onRequest({ request: request('PUT', '{}'), params: { key: ['building'] }, env });
    assert.equal(put.status, 429);
    assert.equal(put.headers.get('Retry-After'), '60');
    assert.deepEqual(keys, ['203.0.113.7']);
    assert.equal(kv.values.size, 0);

    const get = await onRequest({ request: request('GET'), params: { key: ['building'] }, env });
    assert.equal(get.status, 404);
    assert.equal(keys.length, 1);
  });

  it('other methods return 405', async () => {
    for (const method of ['POST', 'DELETE', 'PATCH']) {
      const response = await call(method, 'building', method === 'DELETE' ? undefined : '{}');
      assert.equal(response.status, 405);
      assert.equal(response.headers.get('Allow'), 'GET, PUT');
    }
  });
});
