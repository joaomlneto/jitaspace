# syntax=docker/dockerfile:1.10
#
# The web app. Build with the REPOSITORY ROOT as the context:
#
#   docker build -f apps/web/Dockerfile --secret id=env,src=.env -t jitaspace-web .
#
# `next build` prerenders pages from the databases (`cacheComponents`), so the
# build needs the same variables as a real run AND a reachable DATABASE_URL and
# EVE_BUILDS_DATABASE_URL. Supply them in any of these ways:
#   - an `apps/web/.env` file in the build context, which Dokploy writes from
#     the app's variables when "Create Environment File" is on (its default).
#     It is mounted for `next build` alone and is not in the image, or
#   - a BuildKit secret named `env`, mounted as the root `.env` that the
#     `with-env` script already reads (nothing is written to an image layer), or
#   - build arguments, for hosts that only offer those. A database URL passed
#     this way is visible in `docker history`, so keep such an image private.
# Credentials that are nothing but a secret (SENTRY_AUTH_TOKEN, for source map
# upload) have no build argument on purpose: pass them in the `env` secret, or
# as a BuildKit secret of their own named after the variable, for hosts that
# take build secrets one variable at a time:
#
#   docker build --secret id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN ...
#
# Without the token the build still succeeds; it only skips the upload.
# NEXT_PUBLIC_* values are inlined into the browser bundle at build time: a
# different public value needs a new image, not a new container variable.

FROM node:24-bookworm-slim AS base
ENV PNPM_HOME=/pnpm \
    PATH=/pnpm:$PATH \
    COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    NEXT_TELEMETRY_DISABLED=1
# ca-certificates: TLS to the databases, ESI and Sentry. openssl: Prisma.
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates openssl \
 && rm -rf /var/lib/apt/lists/* \
 && corepack enable
WORKDIR /repo

# Only the files `pnpm install` reads, so the install layer below is reused
# until a manifest or the lockfile changes.
FROM base AS manifests
COPY . /src
# Moved out of the source tree, so the copies below cannot pick it up. Empty
# when there is none: a bind mount needs its source to exist.
RUN if [ -f /src/apps/web/.env ]; then mv /src/apps/web/.env /build.env; \
    else touch /build.env; fi
RUN mkdir /out \
 && cd /src \
 && find . -name package.json -exec cp --parents {} /out/ \; \
 && cp pnpm-lock.yaml pnpm-workspace.yaml /out/
# The commit being built, read from .git; empty when the context has no .git.
RUN head="$(cat /src/.git/HEAD 2>/dev/null || true)"; \
    case "$head" in \
      "ref: "*) ref="${head#ref: }"; \
        sha="$(cat "/src/.git/$ref" 2>/dev/null \
          || sed -n "s| $ref\$||p" /src/.git/packed-refs 2>/dev/null)" ;; \
      *) sha="$head" ;; \
    esac; \
    printf %s "$sha" > /release

FROM base AS build
# CI=1 makes next.config.mjs skip type-checking during the build, as on Vercel;
# types are gated by `pnpm type-check` in CI.
# The image never runs Cypress, so its binary is not downloaded.
ENV CI=1 \
    CYPRESS_INSTALL_BINARY=0
# Generating the Prisma client's type declarations needs more heap than Node's
# default allows (it fails with ERR_WORKER_OUT_OF_MEMORY). Raise or lower it
# with --build-arg to suit the build machine's memory.
ARG NODE_MAX_OLD_SPACE_MB=6144
ENV NODE_OPTIONS=--max-old-space-size=${NODE_MAX_OLD_SPACE_MB}
COPY --from=manifests /out .
# Install scripts need the source, so they run in `pnpm rebuild` below.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts
# Named one by one so that a stray file at the repository root never reaches the
# image. .gitignore: without git, Turbo reads it to leave node_modules and build
# output out of its hashes.
COPY .gitignore turbo.json ./
COPY --from=manifests /src/apps ./apps
COPY packages ./packages
COPY tooling ./tooling
RUN pnpm rebuild
RUN pnpm db:generate

ARG DATABASE_URL
ARG EVE_BUILDS_DATABASE_URL
ARG EVE_BUILDS_DATABASE_SCHEMA
ARG REDIS_URL
ARG NEXT_CACHE_REDIS_URL
ARG NEXT_PUBLIC_GOOGLE_TAG_ID
ARG NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN
ARG NEXT_PUBLIC_POSTHOG_HOST
ARG NEXT_PUBLIC_DISCORD_INVITE_LINK
ARG SKIP_ENV_VALIDATION
# Defaults to the commit being built.
ARG SENTRY_RELEASE
COPY --from=manifests /release /release
RUN --mount=type=bind,from=manifests,source=/build.env,target=/repo/apps/web/.env \
    --mount=type=secret,id=env,target=/repo/.env,required=false \
    --mount=type=secret,id=SENTRY_AUTH_TOKEN,env=SENTRY_AUTH_TOKEN,required=false \
    --mount=type=cache,id=jitaspace-turbo,target=/turbo-cache,sharing=locked \
    --mount=type=cache,id=jitaspace-web-next,target=/repo/apps/web/.next/cache,sharing=locked \
    release="${SENTRY_RELEASE:-$(cat /release)}" \
 && if [ -n "$release" ]; then export SENTRY_RELEASE="$release"; else unset SENTRY_RELEASE; fi \
 && pnpm exec turbo run build --filter=@jitaspace/web --cache-dir=/turbo-cache

# Not a `standalone` build: the image carries the whole workspace and its
# node_modules, which is large but runs exactly what Vercel runs. Slimming it
# with `output: "standalone"` is a follow-up.
FROM build AS runner
# NODE_OPTIONS and CI are cleared: they are build settings, and this stage
# inherits the build stage's environment. Left in place, the server would run
# with the build's 6 GB heap limit.
ENV NODE_ENV=production \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    NODE_OPTIONS= \
    CI=
WORKDIR /repo/apps/web
# `next start` writes regenerated pages and its caches under .next.
RUN chown -R node:node /repo/apps/web/.next
USER node
EXPOSE 3000
CMD ["sh", "-c", "exec node \"$(node -p \"require.resolve('next/dist/bin/next')\")\" start"]
