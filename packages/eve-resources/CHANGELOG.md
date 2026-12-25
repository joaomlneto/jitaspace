# @jitaspace/eve-resources

## 0.1.1 — 2026-12-13

- Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically. ([#1011](https://github.com/joaomlneto/jitaspace/pull/1011))

## 0.1.0 — 2026-10-05

- Add `@jitaspace/eve-resources`, a dependency-free, isomorphic toolkit for EVE Online's content CDN: resolve the build pointer → app index → resfile index chain for every server (CCP and NetEase) and platform, look files up by `res:/` path and build their CDN URLs, navigate the resource tree lazily (`buildTreeIndex` / `listChildren`), classify files by extension, and fetch their bytes (`fetchResourceBytes`, `fetchResourceHead`). Also exports historical build tables (`KNOWN_BUILDS`, `BUILD_DATES`, `BUILD_TIMESTAMPS`) and `fetchBuildDate`. ([#814](https://github.com/joaomlneto/jitaspace/pull/814))
