'use strict';
// Preloaded into Evolution API with `node --require /railway/guard.cjs dist/main`.
// It wraps the HTTP server's "request" event before Express sees it and does two things:
//
// 1. GET/HEAD /healthz answers 200 without touching WhatsApp or the network. Evolution's
//    own "/" fetches web.whatsapp.com on every call, so it is no healthcheck. The server
//    only starts listening after Prisma connected to Postgres, so an answer here means
//    the API is up.
// 2. Instance isolation (backport of the Evolution API 2.3.8 security fix for
//    evolution-foundation/evolution-api#2435). In 2.3.7, routes with /:instanceName
//    merge the query string into the instance object after the API key was checked
//    for the path's instance, so `?instanceName=other` let one instance's key act on
//    another instance. 2.3.8 drops `instanceName` and `instanceId` from the query before
//    that merge. This guard removes them from the query string of every request, also
//    in qs bracket forms such as instanceName[0]=..., except on /instance/fetchInstances,
//    which re-checks the key against every instance it returns.

const http = require('node:http');

const HEALTH_PATH = '/healthz';
const PROTECTED_KEYS = new Set(['instanceName', 'instanceId']);
const FILTER_EXEMPT_PATH = '/instance/fetchinstances';

function decodeKey(raw) {
  try {
    return decodeURIComponent(raw.replace(/\+/g, ' '));
  } catch {
    return raw;
  }
}

// Name of a query parameter as the qs parser sees it: "a[b]=1" and "a[]=1" both set "a".
function baseKey(segment) {
  const eq = segment.indexOf('=');
  const key = decodeKey(eq === -1 ? segment : segment.slice(0, eq));
  const bracket = key.indexOf('[');
  return bracket > 0 ? key.slice(0, bracket) : key;
}

function normalizePath(path) {
  // Express matches routes case-insensitively and ignores one trailing slash.
  const lower = path.toLowerCase();
  return lower.length > 1 && lower.endsWith('/') ? lower.slice(0, -1) : lower;
}

// Returns { url, removed } with protected keys taken out of the query string.
function stripProtected(url) {
  const q = url.indexOf('?');
  if (q === -1) return { url, removed: [] };
  const path = url.slice(0, q);
  if (normalizePath(path) === FILTER_EXEMPT_PATH) return { url, removed: [] };
  const removed = [];
  const kept = url
    .slice(q + 1)
    .split('&')
    .filter((segment) => {
      if (segment === '') return false;
      const key = baseKey(segment);
      if (PROTECTED_KEYS.has(key)) {
        removed.push(key);
        return false;
      }
      return true;
    });
  if (removed.length === 0) return { url, removed };
  return { url: kept.length ? `${path}?${kept.join('&')}` : path, removed };
}

function isHealthRequest(req) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  const q = req.url.indexOf('?');
  return (q === -1 ? req.url : req.url.slice(0, q)) === HEALTH_PATH;
}

function answerHealth(req, res) {
  const body = JSON.stringify({ status: 'ok' });
  res.writeHead(200, {
    'content-type': 'application/json',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
  });
  res.end(req.method === 'HEAD' ? undefined : body);
}

function install(Server = http.Server, log = console) {
  if (Server.prototype.__railwayGuard) return;
  const originalEmit = Server.prototype.emit;
  Server.prototype.emit = function emit(event, req, res, ...rest) {
    if (event === 'request' && req && typeof req.url === 'string') {
      if (isHealthRequest(req)) {
        answerHealth(req, res);
        return true;
      }
      const result = stripProtected(req.url);
      if (result.removed.length) {
        const path = result.url.split('?')[0];
        log.warn(`[railway-guard] ignored query parameter(s) ${result.removed.join(', ')} on ${req.method} ${path}`);
        req.url = result.url;
      }
    }
    return originalEmit.call(this, event, req, res, ...rest);
  };
  Object.defineProperty(Server.prototype, '__railwayGuard', { value: true });
}

module.exports = { stripProtected, isHealthRequest, install };

if (require.main !== module && !process.env.RAILWAY_GUARD_NO_INSTALL) {
  install();
}
