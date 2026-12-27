import { useQuery } from "@tanstack/react-query";

/**
 * In-game names of the dungeons the SDE refers to only by id, by dungeon id,
 * from the CDN-cached `/api/history/dungeon-names`. Undefined until loaded, or
 * if the fetch fails: those dungeons then show their id.
 */
export function useStoredDungeonNames(
  enabled = true,
): Partial<Record<number, string>> | undefined {
  return useQuery({
    queryKey: ["stored-dungeon-names"],
    queryFn: async (): Promise<Partial<Record<number, string>>> => {
      const response = await fetch("/api/history/dungeon-names");
      if (!response.ok) {
        throw new Error(`/api/history/dungeon-names: HTTP ${response.status}`);
      }
      return (await response.json()) as Partial<Record<number, string>>;
    },
    enabled,
    staleTime: Infinity,
  }).data;
}
