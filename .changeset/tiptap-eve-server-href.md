---
"@jitaspace/tiptap-eve": patch
---

`renderEveHref` now lives in its own module without `"use client"`, so server code in this repository can use it. It is still exported from the package root.
