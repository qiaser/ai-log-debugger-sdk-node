const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const sdk = require('../index');

// Har test se pehle SDK ko clean state mein reset karte hain
function reset() {
  sdk._resetForTests();
  sdk._setRetryDelayForTests(20); // tests fast rahein
}

// Ek chhota local HTTP server banata hai jo requests capture karta hai
function startMockServer(handler) {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        handler(req, body);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      });
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

test('init() apiToken ke bagair error throw karta hai', () => {
  reset();
  assert.throws(() => sdk.init({}), /apiToken/);
});

test('init() sahi se config set karta hai aur hooks lagata hai', () => {
  reset();
  const before = process.listenerCount('uncaughtException');
  sdk.init({ apiToken: 'test-token', endpoint: 'http://127.0.0.1:9999/api/errors/report' });
  const after = process.listenerCount('uncaughtException');

  assert.equal(sdk._isInitializedForTests(), true);
  assert.equal(after, before + 1);
  reset();
});

test('dobara init() call karne se hooks duplicate nahi hote', () => {
  reset();
  sdk.init({ apiToken: 'a', endpoint: 'http://127.0.0.1:9999/api/errors/report' });
  const countAfterFirst = process.listenerCount('uncaughtException');
  sdk.init({ apiToken: 'b', endpoint: 'http://127.0.0.1:9999/api/errors/report' });
  const countAfterSecond = process.listenerCount('uncaughtException');

  assert.equal(countAfterFirst, countAfterSecond);
  reset();
});

test('captureError() backend ko sahi payload bhejta hai', async () => {
  reset();
  let received = null;
  const server = await startMockServer((req, body) => {
    received = { headers: req.headers, payload: JSON.parse(body) };
  });
  const { port } = server.address();

  sdk.init({ apiToken: 'secret-123', endpoint: `http://127.0.0.1:${port}/api/errors/report` });
  await sdk.captureError(new Error('Something broke'));

  assert.equal(received.payload.api_token, 'secret-123');
  assert.equal(received.payload.error_text, 'Something broke');
  assert.equal(received.payload.ai_fix, 'Analyzing...');
  assert.equal(received.payload.severity, 'MEDIUM'); // default
  assert.equal(received.headers.authorization, 'Bearer secret-123');

  server.close();
  reset();
});

test('severity override sahi se bheja jata hai (uppercase normalize sahi)', async () => {
  reset();
  let received = null;
  const server = await startMockServer((req, body) => {
    received = JSON.parse(body);
  });
  const { port } = server.address();

  sdk.init({ apiToken: 't', endpoint: `http://127.0.0.1:${port}/api/errors/report` });
  await sdk.captureError(new Error('critical failure'), { severity: 'critical' });

  assert.equal(received.severity, 'CRITICAL');

  server.close();
  reset();
});

test('invalid severity default MEDIUM par fallback karta hai', async () => {
  reset();
  let received = null;
  const server = await startMockServer((req, body) => {
    received = JSON.parse(body);
  });
  const { port } = server.address();

  sdk.init({ apiToken: 't', endpoint: `http://127.0.0.1:${port}/api/errors/report` });
  await sdk.captureError(new Error('x'), { severity: 'not-a-real-severity' });

  assert.equal(received.severity, 'MEDIUM');

  server.close();
  reset();
});

test('captureError() init() se pehle call ho to crash nahi karta', async () => {
  reset();
  await assert.doesNotReject(async () => {
    await sdk.captureError(new Error('too early'));
  });
});

test('network failure par SDK crash nahi karta (retry ke baad silently resolve)', async () => {
  reset();
  // Koi server nahi chal raha is port par — connection refused hoga
  sdk.init({ apiToken: 't', endpoint: 'http://127.0.0.1:1/api/errors/report' });

  await assert.doesNotReject(async () => {
    await sdk.captureError(new Error('network down test'));
  });

  reset();
});

test('expressErrorHandler() next(err) call karta hai aur error report karta hai', async () => {
  reset();
  let received = null;
  const server = await startMockServer((req, body) => {
    received = JSON.parse(body);
  });
  const { port } = server.address();

  sdk.init({ apiToken: 't', endpoint: `http://127.0.0.1:${port}/api/errors/report` });
  const middleware = sdk.expressErrorHandler();

  let nextCalledWith = null;
  const err = new Error('route crashed');
  middleware(err, {}, {}, (e) => {
    nextCalledWith = e;
  });

  // captureError() async hai — ek tick wait karte hain
  await new Promise((r) => setTimeout(r, 50));

  assert.equal(nextCalledWith, err);
  assert.equal(received.error_text, 'route crashed');
  assert.equal(received.severity, 'HIGH');

  server.close();
  reset();
});
