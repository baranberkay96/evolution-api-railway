# Evolution API v2.3.7 WhatsApp API (Postgres + Redis): Railway template spec

## Listing

| Field | Value |
|---|---|
| Name | **Evolution API v2.3.7 WhatsApp API (Postgres + Redis)** (52 chars; carries the pinned version) |
| Description | Self-hosted WhatsApp REST API with Manager UI, webhooks and API-key auth. (73 chars) |
| Category | Automation |
| Tags | evolution-api, whatsapp, whatsapp-api, baileys, chatbot, n8n, chatwoot, typebot, webhooks, messaging |
| Icon | `https://cdn.jsdelivr.net/gh/evolution-foundation/evolution-api@2.3.7/public/images/evolution-logo.png` (upstream logo, unmodified, version-pinned URL) |
| Repo | `baranberkay96/evolution-api-railway`, service root `/services/evolution-api` |

## Base market templates

About 85 Railway templates match Evolution API or WhatsApp (2026-11-14, about 2.3k recent deploys in total). The seven most used were read (`_market/`):

| Code | Active | Image | Notes |
|---|---|---|---|
| `evolution-api-4` | 5,466 | `evoapicloud/evolution-api:latest` | Postgres 17 + Redis; no healthcheck, no volume |
| `evolution-api-whatsapp` | 558 | `:v2.3.7` | same variables; "[Updated Nov'26]" name |
| `self-host-evolution-api` | 325 | untagged (= latest) | no healthcheck |
| `evolution-api-minimal` | 251 | `:latest` | volume `/evolution/instances` |
| `evolution-api-with-postgres` | 108 | `:latest` | no Redis |
| `evolution-api-railway-template` | 78 | `:latest` | |
| `evolution-api-updated-jul-26` | 46 | third-party repo build | |

All of them set only `SERVER_URL`, `AUTHENTICATION_API_KEY`, `DATABASE_*` and `CACHE_REDIS_*`. `latest` currently points to an image pushed on 2026-05-06 (2.4.0 release-candidate line), so those templates change version under their users.

### Improvements over market templates

- Pinned by digest to the latest stable release (2.3.7) instead of `latest`; version in the listing name.
- Runs the official application files on Node.js 24.22.3 LTS instead of the image's Node.js 24.11.1 (October/November 2026 Node.js security releases; upstream issue #2761).
- Fix for "connected but no messages after ~50 minutes" (Baileys `<status>` ack, upstream issue #2778 / PR #2788).
- Backport of the 2.3.8 instance-isolation security fix (#2435) as a request guard.
- Real healthcheck (`/healthz`); upstream's `/` calls web.whatsapp.com on every request, and the market templates have none.
- Start script waits for Postgres and Redis, retries migrations, never prints the database URL (upstream's script logs it with the password).
- Invalid form values fall back with a warning; an unusable API key locks the API instead of opening it or failing the deploy.
- Example secrets removed from the `.env` file that dotenv loads for unset variables (upstream's example API key `429683C4…` would otherwise apply when the variable is deleted).
- Telemetry off by default; Cloud API webhook verify token generated instead of the public default `evolution`.
- Chatwoot, Typebot, OpenAI, Dify, n8n, Flowise and EvoAI integrations enabled (they are off in upstream's `.env.example` and in the market templates).
- Redis with append-only persistence (session keys live there); volume on the API service, so Railway never runs two copies of the same WhatsApp session during a redeploy.
- License and WhatsApp risk notices in README, NOTICE and the start log.

## Pinned versions

| Component | Reference | Released | Checked |
|---|---|---|---|
| Evolution API | `evoapicloud/evolution-api:v2.3.7@sha256:1bd8afc4a6cf48822e6cf02469aeae7bd35a12a6b616eacd1291926307f4d339` (git tag `2.3.7`) | 2025-12-05 | 2026-11-14 |
| Node.js base | `node:24.22.3-alpine3.23@sha256:3946fb783fdce8a2812136ea694bc95c698c4f4096f3fd18568dc27a8ac389dc` | 2026-11-11 | 2026-11-14 |
| Postgres | `ghcr.io/railwayapp-templates/postgres-ssl:18` (Railway's standard) | — | 2026-11-14 |
| Redis | `redis:8.2.11@sha256:b0b01167ff47bc3868e56a967895a26be4230891a1f42a78ab61cdd227accc8d` | 2026-11-05 | 2026-11-14 |
| Baileys (inside the image) | 7.0.0-rc.9, `lib/Socket/messages-recv.js` SHA-256 `8b9329dd…5d873e` before the patch | — | 2026-11-14 |

Why not 2.4.0: `2.4.0-rc2` (2026-05-17) is a pre-release, lacks the 2.3.8 security fix and the status-ack fix as well. `release/2.3.8` (2026-11-06) is not tagged and has no image. When 2.3.8 ships, change both `ARG`s in the Dockerfile, drop the guard's query filter if desired, and keep the Baileys patch only if the new image still needs it (the build stops when the file hash differs).

## Architecture

```
Internet ── HTTPS (Railway edge) ──► Evolution API :8080  (node --require /railway/guard.cjs dist/main.js)
                                       │  /healthz (guard), /manager (official Manager build), REST API (apikey header)
                                       │  WhatsApp Web websockets (Baileys) ──► WhatsApp servers
                                       ├── Postgres  (postgres.railway.internal:5432)  instances, creds, messages, contacts
                                       └── Redis     (redis.railway.internal:6379)     cache, Signal session keys (AOF)
Volume /evolution/instances  (file fallback when Redis is off)
```

## Services

### Evolution API

| Setting | Value |
|---|---|
| Source | repo `baranberkay96/evolution-api-railway`, root `/services/evolution-api` (Dockerfile) |
| Start | image entrypoint `/railway/start.sh` |
| Healthcheck | `/healthz`, timeout 900 s (first deploy waits for Postgres and Redis) |
| Domain | public, target port 8080 |
| Volume | `/evolution/instances` |
| Restart | ALWAYS |
| Replicas | 1 (never more: one WhatsApp session per process) |

Files: `Dockerfile`, `railway/start.sh` (validation, waits, migrations, exec), `railway/wait-for.cjs` (TCP wait, IPv6/IPv4), `railway/guard.cjs` (health + instance isolation), `railway/build-patch.cjs` (Baileys patch, `.env` cleanup, image checks), `test/guard.test.cjs` (`node --test test/guard.test.cjs`, 8 tests).

### Postgres, Redis

Railway's database definitions. Redis adds `--appendonly yes --appendfsync everysec` because Evolution API keeps WhatsApp Signal keys in Redis; losing them breaks message decryption for that number.

## Variables (Evolution API)

| Variable | Default | Notes |
|---|---|---|
| `AUTHENTICATION_API_KEY` | `secret(48)` | Global key; Manager login. Invalid → locked with a random key |
| `SERVER_URL` | `https://${{RAILWAY_PUBLIC_DOMAIN}}` | Invalid → that same value |
| `PORT` | 8080 | Invalid → 8080; also sets `SERVER_PORT` |
| `DATABASE_PROVIDER` | postgresql | Anything else → postgresql |
| `DATABASE_CONNECTION_URI` | `${{Postgres.DATABASE_URL}}` | |
| `DATABASE_CONNECTION_CLIENT_NAME` | evolution_exchange | Upstream default; keeps instances loadable |
| `CACHE_REDIS_ENABLED` / `CACHE_REDIS_URI` | true / `${{Redis.REDIS_URL}}` | Invalid URI → Redis off, files on the volume |
| `CACHE_REDIS_SAVE_INSTANCES`, `CACHE_LOCAL_ENABLED` | false | |
| `CHATWOOT/TYPEBOT/OPENAI/DIFY/N8N/FLOWISE/EVOAI_ENABLED` | true | Integration routes; configured per instance |
| `WEBHOOK_GLOBAL_ENABLED`, `WEBHOOK_GLOBAL_URL` | false, empty | |
| `WA_BUSINESS_TOKEN_WEBHOOK` | `secret(32)` | Cloud API webhook verify token |
| `WA_BUSINESS_URL`, `WA_BUSINESS_VERSION`, `WA_BUSINESS_LANGUAGE` | graph.facebook.com, v23.0, en_US | |
| `QRCODE_LIMIT`, `CONFIG_SESSION_PHONE_CLIENT`, `CONFIG_SESSION_PHONE_NAME` | 30, Evolution API, Chrome | |
| `DEL_INSTANCE`, `LANGUAGE`, `LOG_LEVEL`, `LOG_BAILEYS`, `LOG_COLOR` | false, en, ERROR,WARN,INFO,LOG,WEBHOOKS, error, false | |
| `TELEMETRY_ENABLED` | false | |
| `CORS_ORIGIN`, `TZ` | *, UTC | |

Forced by the start script: `SERVER_TYPE=http`, `DATABASE_SAVE_DATA_INSTANCE=true`. Not in the form but honoured: every other upstream variable (`S3_*`, `RABBITMQ_*`, `WEBSOCKET_*`, `PROXY_*`, `PROMETHEUS_METRICS`, …) and `RAILWAY_WAIT_SECONDS` (Postgres wait, default 600).

## Resource profile

Measured on Railway (2026-11-14, test project, 5-minute samples over about 3.5 hours):

| Service | Idle | Peak (one instance generating QR codes) |
|---|---|---|
| Evolution API | 0.12 GB | 0.28 GB |
| Postgres | 0.06 GB | 0.12 GB |
| Redis | 0.03 GB | 0.03 GB |

CPU stays near 0 at idle (0.05 vCPU peak during instance creation). With every service limited to 0.5 GB and 1 vCPU (Free plan), a redeploy came up healthy, the instance was still there (Postgres) and `/instance/connect` returned a new QR code. Minimum plan: Free (0.5 GB per service) for a few numbers; Trial (1 GB) and Hobby give more headroom. Each connected number adds memory (message history, Signal keys), so size up for many instances.

Estimated cost at Railway prices: about $2-3/month idle (≈0.2 GB total RAM plus three small volumes); a busy installation with several connected numbers and webhooks typically $5-15/month.

## Verification checklist

1. Build log shows `[build-patch] Evolution API 2.3.7 …`, the Baileys line, the `.env` line, `guard self-test ok`, `v24.22.3`.
2. Start log: license notice, `Postgres reachable`, `No pending migrations` / migrations applied, `Redis reachable`, `HTTP - ON: 8080`.
3. `/healthz` 200; `/` 200 with version 2.3.7; `/instance/fetchInstances` 401 without and with a wrong key, 200 with the key.
4. `/manager` loads; login with the server URL and key shows the instance list.
5. `POST /instance/create` returns a QR code (`qrcode.base64`); `connectionState` is `connecting`; delete the instance.
6. With an instance token: `/instance/connectionState/{own}?instanceName=other` answers for the own instance; `/instance/connectionState/other` → 401.
7. Redeploy: instances still listed (Postgres), no duplicate session.
8. Memory idle and with one instance, against Trial (1 GB) and Free (0.5 GB).

## Open questions

- The status-ack fix (#2788) is still an open upstream PR; its effect on a paired number over more than an hour was not tested here (no real number was linked, by design).
- `POST /webhook/meta` (Cloud API) accepts unsigned payloads upstream; only relevant to users of the Cloud API integration.
- Unofficial-protocol risk: WhatsApp may restrict or ban numbers; documented in the README, not something the template can prevent.
