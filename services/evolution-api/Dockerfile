# syntax=docker/dockerfile:1
#
# Evolution API 2.3.7 for Railway.
#
# The application files (/evolution: compiled API, Manager UI, Prisma schema and
# migrations, node_modules) come unmodified from the official image
# evoapicloud/evolution-api:v2.3.7, pinned by digest, except for the two build-time
# edits in railway/build-patch.cjs. They run on a current Node.js 24 LTS Alpine image
# instead of the Node.js 24.11.1 the official image was built on in December 2025
# (Node.js security releases of October and November 2026, see
# evolution-foundation/evolution-api#2761). Same Alpine release (3.23) and the same
# runtime packages as upstream's final stage: tzdata, ffmpeg, bash, openssl.
#
# Pins (checked 2026-11-14 on Docker Hub):
#   evoapicloud/evolution-api:v2.3.7  index digest, pushed 2025-12-05 (latest stable release)
#   node:24.22.3-alpine3.23           index digest, pushed 2026-11-11 (Node.js 24.22.3 LTS)
ARG EVOLUTION_IMAGE=evoapicloud/evolution-api:v2.3.7@sha256:1bd8afc4a6cf48822e6cf02469aeae7bd35a12a6b616eacd1291926307f4d339
ARG NODE_IMAGE=node:24.22.3-alpine3.23@sha256:3946fb783fdce8a2812136ea694bc95c698c4f4096f3fd18568dc27a8ac389dc

FROM ${EVOLUTION_IMAGE} AS evolution

FROM ${NODE_IMAGE}

ENV EVOLUTION_VERSION=2.3.7 \
    DOCKER_ENV=true \
    NODE_ENV=production \
    TZ=UTC \
    CHECKPOINT_DISABLE=1 \
    PRISMA_HIDE_UPDATE_MESSAGE=1

# Alpine packages, with retries for a flaky mirror; the final check fails the build
# if any of them is still missing.
RUN for attempt in 1 2 3 4 5; do \
      apk add --no-cache tzdata ffmpeg bash openssl && break; \
      echo "apk add failed (attempt ${attempt}/5), retrying"; sleep $((attempt * 5)); \
    done; \
    command -v bash && command -v ffmpeg && command -v openssl && test -d /usr/share/zoneinfo

COPY --from=evolution /evolution /evolution
COPY --chmod=0755 railway/ /railway/

WORKDIR /evolution

RUN node /railway/build-patch.cjs \
    && node -e "process.env.RAILWAY_GUARD_NO_INSTALL='1'; const g=require('/railway/guard.cjs'); if (g.stripProtected('/x/a?instanceName=b').url !== '/x/a') process.exit(1); console.log('guard self-test ok')" \
    && node --version

EXPOSE 8080

# Instance data lives in Postgres and Redis; the template mounts a Railway volume at
# /evolution/instances for the file fallback (no VOLUME instruction: Railway rejects it).
ENTRYPOINT ["/railway/start.sh"]
