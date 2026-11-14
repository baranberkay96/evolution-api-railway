# NOTICE: Evolution API v2.3.7 WhatsApp API (Postgres + Redis) template

**This template runs Evolution API (evolution-foundation/evolution-api).** Evolution API is © Evolution Foundation and licensed under the Apache License 2.0 with additional conditions. This is a community template; it is not affiliated with or endorsed by Evolution Foundation, Meta, WhatsApp or Railway.

## Evolution API license summary

From the `LICENSE` file of evolution-foundation/evolution-api (checked at tag `2.3.7` and on `main`, 2026-11-14):

- Apache-2.0 applies, with two additional conditions; if they are not met, a commercial license from the producer may be required:
  1. **Logo and copyright:** when using Evolution API's frontend components (the Manager), you may not remove or modify the logo or copyright information in the console or applications.
  2. **Usage notification:** if Evolution API is used as part of any project, including closed-source systems, a clear notice that Evolution API is used must be visible to system administrators and accessible from the system's documentation or settings page.
- Licensing contact (per the current LICENSE): suporte@evofoundation.com.br.
- "Evolution Foundation", "Evolution" and "Evolution API", the wordmark and logo are trademarks of Evolution Foundation (`TRADEMARKS.md`, version 1.0, 2026-05-06). This template refers to them nominatively and serves the official Manager build unmodified.

How this template complies:

- The Manager UI (`/evolution/manager`) is copied unmodified from the official image; logo and copyright stay in place.
- The README and this NOTICE state that Evolution API is used, and the service prints the notice and the license summary in its log at every start.
- The marketplace icon is Evolution API's own logo file, unmodified, loaded from the upstream repository at tag 2.3.7 (`public/images/evolution-logo.png`).
- If you build a product on this deployment, you are responsible for showing the usage notice to your own administrators.

## Components

| Component | Source | License | How it is used |
|---|---|---|---|
| Evolution API 2.3.7 | https://github.com/evolution-foundation/evolution-api, image `evoapicloud/evolution-api:v2.3.7@sha256:1bd8afc4a6cf48822e6cf02469aeae7bd35a12a6b616eacd1291926307f4d339` | Apache-2.0 with additional conditions | `/evolution` copied from the image (`COPY --from`); two build-time edits below |
| Evolution Manager (built into the image) | https://github.com/evolution-foundation/evolution-manager-v2 | Apache-2.0 with the same conditions | Served unmodified at `/manager` |
| Baileys 7.0.0-rc.9 (in the image's node_modules) | https://github.com/WhiskeySockets/Baileys | MIT | WhatsApp Web protocol library; one file patched (below) |
| Node.js 24.22.3 on Alpine 3.23 | `node:24.22.3-alpine3.23@sha256:3946fb783fdce8a2812136ea694bc95c698c4f4096f3fd18568dc27a8ac389dc` | MIT (Node.js), Alpine package licenses | Runtime base image |
| Alpine packages tzdata, ffmpeg, bash, openssl | Alpine 3.23 repositories | Each package's own license | Same runtime packages as upstream's Dockerfile |
| Postgres | `ghcr.io/railwayapp-templates/postgres-ssl:18` | PostgreSQL License | Database service |
| Redis 8.2.11 | `redis:8.2.11` (Docker Official Image) | RSALv2 / SSPLv1 / AGPLv3 (Redis 8) | Cache and session-key service |

Upstream's own NOTICE (on `main`) adds: Evolution API includes software derived from CodeChat WhatsApp API (https://github.com/code-chat-br/whatsapp-api, MIT), which implemented the Baileys library.

## Modified files (Apache-2.0 section 4(b))

`services/evolution-api/railway/build-patch.cjs` changes two files from the official image at build time and is the complete record of the changes:

1. `node_modules/baileys/lib/Socket/messages-recv.js` (Baileys, MIT): adds a `handleStatus` handler that acknowledges `<status>` stanzas, registers it for offline nodes and for `CB:status`. Same change as the open upstream pull request evolution-foundation/evolution-api#2788 (`patches/baileys+7.0.0-rc.9.patch`), re-applied with our own script; the file's SHA-256 is checked first.
2. `/evolution/.env` (copy of upstream `.env.example`, loaded by dotenv for unset variables): the lines with example secrets and endpoints (`AUTHENTICATION_API_KEY`, `SERVER_URL`, `DATABASE_CONNECTION_URI`, `CACHE_REDIS_URI`, `METRICS_*`, `SSL_CONF_*`, `CHATWOOT_IMPORT_DATABASE_CONNECTION_URI`, `WA_BUSINESS_TOKEN_WEBHOOK`) are removed.

Not a file change, but behaviour added at run time by `services/evolution-api/railway/guard.cjs` (preloaded with `node --require`): `GET /healthz`, and removal of `instanceName`/`instanceId` from query strings (except `/instance/fetchInstances`), which reproduces the effect of the 2.3.8 security fix in `src/api/abstract/abstract.router.ts` (release/2.3.8, 2026-11-06, issue #2435) without changing Evolution API's files.

`services/evolution-api/railway/start.sh` replaces upstream's `Docker/scripts/deploy_database.sh` start sequence (same `prisma migrate deploy` on the PostgreSQL migrations, without printing the database URL, with waits and retries).

The files written for this template (Dockerfile, `railway/*`, tests and documentation) are offered under the Apache License 2.0.

## Market templates reviewed

Seven Railway marketplace templates for Evolution API were read for comparison (2026-11-14): `evolution-api-4`, `evolution-api-whatsapp`, `self-host-evolution-api`, `evolution-api-minimal`, `evolution-api-with-postgres`, `evolution-api-railway-template`, `evolution-api-updated-jul-26`. Nothing was copied from them; the README and scripts were written for this template. The Postgres and Redis service definitions follow Railway's own database templates.

Upstream files checked for this version: `Dockerfile`, `docker-compose.yaml`, `.env.example`, `package.json`, `Docker/scripts/deploy_database.sh`, `src/config/env.config.ts`, `src/api/guards/auth.guard.ts`, `src/api/abstract/abstract.router.ts`, `src/api/routes/index.router.ts` at tag `2.3.7`; `LICENSE`, `NOTICE`, `TRADEMARKS.md` on `main`; the compare `2.3.7...release/2.3.8`; pull request #2788.
