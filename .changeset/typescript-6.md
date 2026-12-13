---
"@jitaspace/auth-utils": patch
"@jitaspace/db": patch
"@jitaspace/esi-metadata": patch
"@jitaspace/eve-icons": patch
"@jitaspace/eve-resources": patch
"@jitaspace/solar-system-map": patch
"@jitaspace/tiptap-eve": patch
---

Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically.
