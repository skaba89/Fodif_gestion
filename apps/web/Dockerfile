FROM node:24-bookworm-slim AS dependencies
# `corepack enable` alone worked while this image was on node:22-bookworm-slim (which bundled
# Corepack); a Dependabot base-image bump to node:26-bookworm-slim broke it - Node dropped
# Corepack from the default distribution starting with Node 25, so `corepack enable` failed with
# "corepack: not found" on that line (confirmed the hard way: PR #40's CI failed on exactly this
# after that bump landed on main via a separate, already-merged Dependabot PR). This image now
# pins the 24.x LTS line, which still keeps Corepack as experimental
# (https://github.com/nodejs/corepack/issues/722) - but installing pnpm straight through npm,
# bundled on every Node line regardless of Corepack's fate, sidesteps the question entirely, so
# this line survives whichever line the base image tracks next.
RUN npm install -g pnpm@9.15.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN pnpm install --frozen-lockfile

FROM dependencies AS build
COPY apps/web apps/web
RUN pnpm --filter @fodip/web build
# `pnpm install --frozen-lockfile` above is workspace-wide, not scoped to @fodip/web: it resolves
# and installs every package's dependencies - apps/api's devDependencies (@nestjs/cli, ts-jest...)
# included - into this same shared node_modules, because pnpm workspaces hoist and link across
# the whole workspace by default. A naive `COPY node_modules` into the runtime image would ship
# all of that. `pnpm deploy --prod` builds a fresh, package-scoped node_modules containing only
# what @fodip/web itself declares in "dependencies" (verified: the deploy output serves the built
# app correctly with `next start`, and a scan of its node_modules found zero copies of any
# devDependency - the exact class of finding Trivy's image scan caught here before this fix).
RUN pnpm --filter @fodip/web deploy --prod /app/deploy

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
# The immutable Node base digest can lag a Debian point-security rebuild. Upgrade the runtime
# PCRE2 library explicitly: Trivy blocks known HIGH findings and Debian already publishes the
# corrected bookworm package (CVE-2026-86145 and CVE-2026-89161).
# The purge then really uninstalls what neither Node.js (it embeds its own zlib and OpenSSL) nor the
# start scripts use: package managers, perl, gzip, systemd/udev and zlib libraries. Five accepted
# CVEs leave the image with their packages, the CRITICAL zlib1g one included. dpkg removes itself
# last: no package can be installed in this image any more. See docs/61-SECURITE-DONNEES-CONFORMITE.md.
RUN apt-get update \
  && apt-get install --yes --no-install-recommends --only-upgrade libpcre2-8-0 \
  && rm -rf /var/lib/apt/lists/* \
  && dpkg --purge --force-depends --force-remove-essential \
    apt libapt-pkg6.0 gpgv util-linux util-linux-extra bsdutils mount login e2fsprogs logsave \
    perl-base gzip ncurses-bin libsystemd0 libudev1 zlib1g dpkg \
  && node -e "const z=require('zlib');if(z.gunzipSync(z.gzipSync('ok'))+''!=='ok')process.exit(1)" \
  && bash -c true
# npm (and, on this 24.x line, Corepack too - see the `dependencies` stage above) ships inside the
# base Node.js image for building/installing - this runtime stage never invokes any of them (CMD
# only ever runs `node`), yet npm's own bundled dependencies (it vendors its own tar,
# brace-expansion, etc., entirely unrelated to this app's pnpm-lock.yaml) were showing up as
# CRITICAL/HIGH findings in the Trivy image scan - confirmed by diffing their exact "Installed
# Version" against what ships inside a real Node install's own lib/node_modules/npm, not guessed.
# Removing what is never used at runtime is the actual fix, not chasing each of npm's own
# transitive CVEs one at a time as they're disclosed upstream.
RUN rm -rf /usr/local/lib/node_modules && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
WORKDIR /app
COPY --from=build /app/deploy/node_modules ./node_modules
COPY --from=build /app/deploy/package.json ./package.json
COPY --chown=node:node --from=build /app/deploy/.next ./.next
# `pnpm deploy` intentionally packages dependencies and build output only. Next still reads
# runtime options such as `poweredByHeader` from this file when `next start` boots; without it,
# the container silently falls back to defaults even though local production starts do not.
COPY --chown=node:node --from=build /app/apps/web/next.config.ts ./next.config.ts
# Unlike .next, Next.js reads public/ straight off disk at request time rather than bundling it
# into the build output - omitting this copy step made every file under apps/web/public/ (axe D2:
# manifest.webmanifest, sw.js, the icons) 404 in the actual container while working fine outside
# Docker, where the full source tree (public/ included) is already on disk. Caught by CI, not by
# local verification run straight from the repo checkout - real root cause, confirmed by
# reproducing the same 404 locally after temporarily removing apps/web/public/ and serving with
# `next start` from that stripped directory.
COPY --chown=node:node --from=build /app/deploy/public ./public
# Startup policy is kept outside the Docker CMD so it can fail closed before Next.js starts when
# a PPD/PROD deployment is accidentally configured with DEMO_MODE=true. Hosted qualification also
# disables it in render.yaml; synthetic-data mode is restricted to local/CI use.
COPY --chown=node:node --from=build /app/apps/web/scripts/start-web.sh ./scripts/start-web.sh
USER node
EXPOSE 3000
# Sprint Enterprise 0, axe E7 (architecture Docker entreprise, docs/14-ROADMAP-SAAS-PREMIUM.md) -
# unlike the api service, docker-compose.yml never gave `web` a healthcheck at all - baked in here
# instead, so it works the same way for `docker run` standalone, `docker ps`'s STATUS column, and
# a Kubernetes liveness/readiness probe, none of which read docker-compose.yml. Reads PORT from
# the process environment itself (JSON/exec form CMD, not shell form - no ${...} shell
# substitution happens here), so it checks whatever port the container is actually bound to,
# Render's own assigned PORT included, not a value hardcoded independently of the CMD below.
# `/` (the public landing page - accueil institutionnel) rather than an API route: this image
# serves no API of its own to check, and `/` needs no session/cookie to load successfully.
HEALTHCHECK --interval=10s --timeout=5s --start-period=10s --retries=12 \
  CMD ["node", "-e", "fetch('http://localhost:'+(process.env.PORT||3000)+'/').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"]
CMD ["sh", "scripts/start-web.sh"]
