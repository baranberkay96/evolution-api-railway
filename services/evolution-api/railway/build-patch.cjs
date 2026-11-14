'use strict';
// Build-time changes to the files copied from the pinned Evolution API image.
// Runs once in the Dockerfile (`node /railway/build-patch.cjs`). Every step checks
// what it expects and exits non-zero otherwise, so a changed upstream image fails the
// build instead of shipping half-patched.
//
// 1. Baileys 7.0.0-rc.9 status ack (backport of the open upstream fix
//    evolution-foundation/evolution-api#2788 for issue #2778): WhatsApp now sends
//    <status> stanzas to linked devices and ends the stream when they are not acked
//    (`stream errored out`, ack class=status). The instance then shows "open" but stops
//    receiving messages. The patch acks the stanza, online and offline, exactly as the
//    upstream patch-package file does.
// 2. /evolution/.env (a copy of upstream .env.example that dotenv loads for every
//    variable Railway does not set): drop the lines that hold example secrets or example
//    endpoints, so an unset variable never falls back to a publicly known value.
// 3. Sanity checks: the Prisma client was generated for PostgreSQL, the entry point exists.

const crypto = require('node:crypto');
const fs = require('node:fs');

const ROOT = process.env.EVOLUTION_ROOT || '/evolution'; // overridable for local tests
const BAILEYS_FILE = `${ROOT}/node_modules/baileys/lib/Socket/messages-recv.js`;
const BAILEYS_VERSION = '7.0.0-rc.9';
const BAILEYS_SHA256 = '8b9329ddf95fa7a1785826d8861af236f5f055ff22a5ed1ce52afdf9565d873e';

const BAILEYS_EDITS = [
  {
    find: '    const handleNotification = async (node) => {\n',
    replace:
      '    const handleStatus = async (node) => {\n' +
      '        await sendMessageAck(node);\n' +
      '    };\n' +
      '    const handleNotification = async (node) => {\n',
  },
  {
    find: "            ['notification', handleNotification]\n        ]);",
    replace: "            ['notification', handleNotification],\n            ['status', handleStatus]\n        ]);",
  },
  {
    find:
      "    ws.on('CB:notification', async (node) => {\n" +
      "        await processNode('notification', node, 'handling notification', handleNotification);\n" +
      '    });\n',
    replace:
      "    ws.on('CB:notification', async (node) => {\n" +
      "        await processNode('notification', node, 'handling notification', handleNotification);\n" +
      '    });\n' +
      "    ws.on('CB:status', async (node) => {\n" +
      "        await processNode('status', node, 'handling status', handleStatus);\n" +
      '    });\n',
  },
];

const ENV_FILE = `${ROOT}/.env`;
// Variables whose .env.example values are public examples (keys, passwords, hosts).
const ENV_DROP = new Set([
  'AUTHENTICATION_API_KEY',
  'SERVER_URL',
  'DATABASE_CONNECTION_URI',
  'CACHE_REDIS_URI',
  'METRICS_USER',
  'METRICS_PASSWORD',
  'METRICS_ALLOWED_IPS',
  'SSL_CONF_PRIVKEY',
  'SSL_CONF_FULLCHAIN',
  'CHATWOOT_IMPORT_DATABASE_CONNECTION_URI',
  'WA_BUSINESS_TOKEN_WEBHOOK',
]);

function fail(message) {
  console.error(`[build-patch] FATAL: ${message}`);
  process.exit(1);
}

function patchBaileys() {
  const pkg = JSON.parse(fs.readFileSync(`${ROOT}/node_modules/baileys/package.json`, 'utf8'));
  if (pkg.version !== BAILEYS_VERSION) fail(`expected baileys ${BAILEYS_VERSION}, found ${pkg.version}`);
  let source = fs.readFileSync(BAILEYS_FILE, 'utf8');
  const sha = crypto.createHash('sha256').update(source).digest('hex');
  if (sha !== BAILEYS_SHA256) fail(`unexpected ${BAILEYS_FILE} (sha256 ${sha})`);
  for (const { find, replace } of BAILEYS_EDITS) {
    const count = source.split(find).length - 1;
    if (count !== 1) fail(`patch anchor found ${count} times: ${JSON.stringify(find.slice(0, 60))}`);
    source = source.replace(find, replace);
  }
  fs.writeFileSync(BAILEYS_FILE, source);
  console.log('[build-patch] baileys: <status> stanzas are acked (evolution-api#2788)');
}

function sanitizeEnv() {
  const lines = fs.readFileSync(ENV_FILE, 'utf8').split('\n');
  const dropped = [];
  const kept = lines.filter((line) => {
    const match = /^\s*([A-Z0-9_]+)\s*=/.exec(line);
    if (match && ENV_DROP.has(match[1])) {
      dropped.push(match[1]);
      return false;
    }
    return true;
  });
  const missing = [...ENV_DROP].filter((name) => !dropped.includes(name));
  if (missing.length) console.log(`[build-patch] .env: not present upstream: ${missing.join(', ')}`);
  fs.writeFileSync(ENV_FILE, kept.join('\n'));
  console.log(`[build-patch] .env: removed example values of ${dropped.join(', ')}`);
}

function checkImage() {
  const schema = fs.readFileSync(`${ROOT}/node_modules/.prisma/client/schema.prisma`, 'utf8');
  if (!/provider\s*=\s*"postgresql"/.test(schema)) fail('Prisma client was not generated for postgresql');
  for (const path of [`${ROOT}/dist/main.js`, `${ROOT}/prisma/postgresql-migrations`, `${ROOT}/manager/dist/index.html`]) {
    if (!fs.existsSync(path)) fail(`missing ${path}`);
  }
  const version = JSON.parse(fs.readFileSync(`${ROOT}/package.json`, 'utf8')).version;
  if (version !== process.env.EVOLUTION_VERSION) fail(`image is Evolution API ${version}, expected ${process.env.EVOLUTION_VERSION}`);
  console.log(`[build-patch] Evolution API ${version}, Prisma client for postgresql, Manager present`);
}

checkImage();
patchBaileys();
sanitizeEnv();
