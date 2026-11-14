'use strict';
// Usage: node wait-for.cjs <label> <url> <default-port> <max-seconds>
// Waits until a TCP connection to the URL's host and port succeeds. Prints only host and
// port, never credentials. Exit 0 when reachable, 1 on timeout, 2 when the URL is invalid.
// Railway starts all services at once, so Postgres and Redis may need a minute on the
// first deploy; private DNS can return IPv6 and IPv4, autoSelectFamily tries both.

const net = require('node:net');

function target(raw, defaultPort) {
  const url = new URL(raw);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const port = Number(url.port || defaultPort);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('no host or port');
  return { host, port };
}

function tryConnect({ host, port }) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, autoSelectFamily: true, timeout: 3000 });
    const done = (ok, reason) => {
      socket.destroy();
      resolve({ ok, reason });
    };
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false, 'timeout'));
    socket.once('error', (err) => done(false, err.code || err.message));
  });
}

async function main() {
  const [label, raw, defaultPort, maxSeconds] = process.argv.slice(2);
  let dest;
  try {
    dest = target(raw, defaultPort);
  } catch (err) {
    console.error(`[railway] ${label}: connection URL is not valid (${err.message})`);
    process.exit(2);
  }
  const deadline = Date.now() + Number(maxSeconds) * 1000;
  for (let attempt = 1; ; attempt += 1) {
    const { ok, reason } = await tryConnect(dest);
    if (ok) {
      console.log(`[railway] ${label} reachable at ${dest.host}:${dest.port}`);
      return;
    }
    if (Date.now() >= deadline) {
      console.error(`[railway] ${label} not reachable at ${dest.host}:${dest.port} after ${maxSeconds}s (${reason})`);
      process.exit(1);
    }
    if (attempt === 1 || attempt % 6 === 0) {
      console.log(`[railway] waiting for ${label} at ${dest.host}:${dest.port} (${reason})`);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
}

main();
