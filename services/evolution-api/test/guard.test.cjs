'use strict';
// Run with: node --test services/evolution-api/test/
process.env.RAILWAY_GUARD_NO_INSTALL = '1';

const assert = require('node:assert/strict');
const http = require('node:http');
const { test } = require('node:test');
const { stripProtected, isHealthRequest, install } = require('../railway/guard.cjs');

test('drops instanceName and instanceId from the query of instance routes', () => {
  assert.deepEqual(stripProtected('/chat/findMessages/mine?instanceName=victim'), {
    url: '/chat/findMessages/mine',
    removed: ['instanceName'],
  });
  assert.deepEqual(stripProtected('/chat/findMessages/mine?page=2&instanceId=abc&limit=5'), {
    url: '/chat/findMessages/mine?page=2&limit=5',
    removed: ['instanceId'],
  });
});

test('catches encoded and bracketed keys the qs parser would accept', () => {
  assert.equal(stripProtected('/message/sendText/mine?instance%4Eame=victim').url, '/message/sendText/mine');
  assert.equal(stripProtected('/message/sendText/mine?instanceName[0]=victim').url, '/message/sendText/mine');
  assert.equal(stripProtected('/message/sendText/mine?instanceName%5B%5D=victim').url, '/message/sendText/mine');
  assert.equal(stripProtected('/x/mine?instanceName[a]=1&ok=1').url, '/x/mine?ok=1');
});

test('keeps other parameters byte for byte', () => {
  const url = '/chat/findChats/mine?remoteJid=123%40s.whatsapp.net&q=a+b&empty=';
  assert.deepEqual(stripProtected(url), { url, removed: [] });
  assert.deepEqual(stripProtected('/instance/connect/mine'), { url: '/instance/connect/mine', removed: [] });
});

test('leaves the fetchInstances filter alone in any case and with a trailing slash', () => {
  for (const path of ['/instance/fetchInstances', '/Instance/FetchInstances/', '/instance/fetchinstances']) {
    const url = `${path}?instanceName=one`;
    assert.deepEqual(stripProtected(url), { url, removed: [] });
  }
});

test('does not treat similar names as protected', () => {
  const url = '/x/mine?instanceNames=a&myinstanceName=b&InstanceName=c';
  assert.deepEqual(stripProtected(url), { url, removed: [] });
});

test('survives malformed percent encoding', () => {
  assert.equal(stripProtected('/x/mine?%E0%A4%A=1&instanceName=v').url, '/x/mine?%E0%A4%A=1');
});

test('health requests are GET or HEAD on /healthz only', () => {
  assert.equal(isHealthRequest({ method: 'GET', url: '/healthz' }), true);
  assert.equal(isHealthRequest({ method: 'HEAD', url: '/healthz?x=1' }), true);
  assert.equal(isHealthRequest({ method: 'POST', url: '/healthz' }), false);
  assert.equal(isHealthRequest({ method: 'GET', url: '/healthz/x' }), false);
});

test('installed guard answers /healthz and rewrites URLs before the app handler', async () => {
  class TestServer extends http.Server {}
  const warnings = [];
  install(TestServer, { warn: (m) => warnings.push(m) });
  install(TestServer, { warn: (m) => warnings.push(m) }); // idempotent
  const seen = [];
  const server = new TestServer((req, res) => {
    seen.push(req.url);
    res.end('app');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const health = await fetch(`${base}/healthz`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok' });
    const app = await fetch(`${base}/chat/findMessages/mine?instanceName=victim&page=1`);
    assert.equal(await app.text(), 'app');
    assert.deepEqual(seen, ['/chat/findMessages/mine?page=1']);
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /instanceName on GET \/chat\/findMessages\/mine$/);
  } finally {
    server.close();
  }
});
