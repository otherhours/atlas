import assert from 'node:assert/strict';
import { Readable } from 'node:stream';

// Feed browser and DOM requests to the same Node handler, without a TCP listener.
export function localFetch(app, origin) {
  return async function request(input, options = {}) {
    const url = new URL(input, origin);
    assert.equal(url.origin, origin);
    const req = Readable.from(options.body ? [Buffer.from(options.body)] : []);
    Object.assign(req, {
      method: options.method ?? 'GET',
      url: url.pathname + url.search,
      headers: Object.fromEntries(new Headers(options.headers)),
    });
    const headers = new Headers();
    let status;
    let body;
    const res = {
      setHeader: (name, value) => headers.set(name, value),
      writeHead(code, values) {
        status = code;
        for (const [name, value] of Object.entries(values)) headers.set(name, value);
      },
      end(bytes) { body = bytes; },
    };
    await app(req, res);
    return new Response(body, { headers, status });
  };
}
