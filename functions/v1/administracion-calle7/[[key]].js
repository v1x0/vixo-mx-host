// Persistence API of the administracion-calle7 feature MFE (Cloudflare Pages Function, same origin as the shell).
// GET/PUT /v1/administracion-calle7/{building|history}, stored in the CALLE7_DATA KV namespace under the same key.
// No session check yet: the production shell runs without authentication (config/shell.config.json).
// Stored values contain owner names: never log request bodies or KV values.

const KEYS = new Set(['building', 'history']);
const MAX_BYTES = 1024 * 1024;

export async function onRequest({ request, params, env }) {
  // Only fetch() calls from the app are served (Sec-Fetch-Dest: empty). Opening the URL in a browser tab,
  // iframe or embed answers 404 so the data is not shown in plain text. Not access control: clients that
  // omit the header (curl) still get through, and the app's own responses are visible in DevTools.
  const dest = request.headers.get('Sec-Fetch-Dest');
  if (dest !== null && dest !== 'empty') {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }

  // [[key]] is a catch-all: only a single segment naming a known key is valid
  const segments = [params.key ?? []].flat();
  const key = segments.length === 1 ? segments[0] : null;
  if (!KEYS.has(key)) {
    return new Response(null, { status: 404 });
  }

  switch (request.method) {
    case 'GET':
      return read(env.CALLE7_DATA, key);
    case 'PUT':
      if (!(await withinWriteLimit(env.CALLE7_WRITES, request))) {
        return new Response(null, { status: 429, headers: { 'Retry-After': '60' } });
      }
      return write(env.CALLE7_DATA, key, request);
    default:
      return new Response(null, { status: 405, headers: { Allow: 'GET, PUT' } });
  }
}

// Writes per client IP, so one client cannot spend the daily KV write quota (1,000 on the Free plan) in seconds.
// Counted per Cloudflare location and approximate; it slows abuse down, it does not stop it. Without the
// binding (unit tests) every write is allowed.
async function withinWriteLimit(limiter, request) {
  if (!limiter) {
    return true;
  }
  const client = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const { success } = await limiter.limit({ key: client });
  return success;
}

async function read(store, key) {
  const value = await store.get(key);
  if (value === null) {
    return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return new Response(value, {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

async function write(store, key, request) {
  // Content-Length can be missing or wrong (chunked uploads): the real size is checked after reading
  if (Number(request.headers.get('Content-Length')) > MAX_BYTES) {
    return new Response(null, { status: 413 });
  }
  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BYTES) {
    return new Response(null, { status: 413 });
  }

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(body);
    JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }

  // Stored as received, so GET returns exactly the same JSON
  await store.put(key, text);
  return new Response(null, { status: 204 });
}
