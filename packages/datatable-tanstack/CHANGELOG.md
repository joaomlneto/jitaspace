# @jitaspace/datatable-tanstack

## 0.3.2 — 2026-11-03

- On a phone, an empty table's message (such as "No data") now stays on screen instead of being centred off to the side of a table wider than the screen. This applies to the default table style; the alternative one chosen in Settings is unchanged. ([#899](https://github.com/joaomlneto/jitaspace/pull/899))

## 0.3.1 — 2026-10-05

- Move the TanStack engine to TanStack Table v9, whose core never reads the clock unless a `debug*` option is on, so v8's `Date.now()` in development (which Next.js cacheComponents rejected during prerender) is gone without a patch. The DataTable contract now requires rows to be objects (`DataTableProps<TData extends object>`), as v9 does. ([#818](https://github.com/joaomlneto/jitaspace/pull/818))

## 0.3.0 — 2026-10-03

- Extend the DataTable contract and drop `mantine-react-table`. ([#805](https://github.com/joaomlneto/jitaspace/pull/805))
  - **`@jitaspace/datatable`**: columns accept `filter` (`text`, `select`,
    `multi-select`, `range`, `boolean`, `date-range`) and `filterAccessor`.
    `isLoading` now means "render a full page of skeleton rows". Rows without a
    sort value (`null`, `undefined`, `""`, an invalid date) sort last in both
    directions. Sorting is single-column, ascending on the first click, then
    toggling. The page survives a change of `data` identity, and steps back if the
    data shrinks under it. The README documents all of this.
  - **`@jitaspace/datatable-common`** (new): the semantics both engines share
    (value reading, sort keys, filter and search matching, facets), plus the Mantine
    toolbar, filter inputs and header filter button.
  - **`@jitaspace/datatable-tanstack`** / **`@jitaspace/datatable-mantine`**:
    implement the above on top of `@jitaspace/datatable-common`. Column filters use
    TanStack's own header popover, or mantine-datatable's built-in one.
    - TanStack: sortable headers are keyboard-operable, and the rows-per-page
      choices include the table's own default page size.
    - mantine-datatable: dates now sort chronologically (every date used to have
      the same empty sort key), and its loading skeleton keeps the pagination
      footer.

## 0.2.0 — 2026-06-13

- Add a DataTable abstraction split across three packages ([#531](https://github.com/joaomlneto/jitaspace/pull/531)):
  - **`@jitaspace/datatable`** — an engine-agnostic contract (types only): a neutral `DataTableColumn`/`DataTableProps` API that implementations satisfy, so the rendering engine can be swapped without touching consumers.
  - **`@jitaspace/datatable-tanstack`** — implementation backed by TanStack Table, styled with Mantine.
  - **`@jitaspace/datatable-mantine`** — implementation backed by the `mantine-datatable` library.

  Both implementations support sorting, global filtering, pagination, column visibility, loading/empty states, and row clicks with identical behaviour. The LP Store table uses the TanStack implementation.
