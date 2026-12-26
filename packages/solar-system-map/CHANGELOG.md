# @jitaspace/solar-system-map

## 0.1.1 — 2026-12-13

- Build and type-check with TypeScript 6.0. No runtime or public-type changes. Each package's tsconfig now lists the ambient `types` (and the DOM `lib`, where used) it relies on, since TypeScript 6 no longer includes every installed `@types/*` package automatically. ([#1011](https://github.com/joaomlneto/jitaspace/pull/1011))

## 0.1.0 — 2026-09-05

- Add an interactive 3D map to the solar system page. Explore the star, planets, moons, stations and stargates in 3D, positioned from their real in-game coordinates; click any body to smoothly fly the camera to it, and switch between a readable compressed overview (the default), an evenly-spaced rings view, and a realistic view that puts every body at its true distance and angle from the star. The map is screen-reader accessible — alongside the canvas it exposes a visually-hidden, nested text listing of every body it draws, named the same way as the on-hover labels. ([#524](https://github.com/joaomlneto/jitaspace/pull/524))

  The map ships as a new publishable, presentational `@jitaspace/solar-system-map` package (built with React Three Fiber); the web page consumes it through a thin adapter that fetches the coordinates from ESI and resolves names.
