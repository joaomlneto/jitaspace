/**
 * A `prisma.<table>` holding every row asked for by id, except the ids in
 * `absent`: for tests that run `ensureReferences` for real.
 */
export const storedRows = (absent: ReadonlySet<number>) => ({
  findMany: ({ where }: { where: Record<string, { in: number[] }> }) =>
    Promise.resolve(
      Object.entries(where).flatMap(([idField, { in: ids }]) =>
        ids.filter((id) => !absent.has(id)).map((id) => ({ [idField]: id })),
      ),
    ),
});
