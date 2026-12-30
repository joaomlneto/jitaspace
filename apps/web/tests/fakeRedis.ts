/** The few Redis commands the fleet routes use, over plain maps. */
export class FakeRedis {
  strings = new Map<string, string>();
  hashes = new Map<string, Map<string, string>>();
  lists = new Map<string, string[]>();

  get = (key: string) => Promise.resolve(this.strings.get(key) ?? null);
  set = (key: string, value: string) => {
    this.strings.set(key, value);
    return Promise.resolve("OK");
  };
  del = (keys: string[]) => {
    for (const key of keys) {
      this.strings.delete(key);
      this.hashes.delete(key);
      this.lists.delete(key);
    }
    return Promise.resolve(keys.length);
  };
  expire = () => Promise.resolve(1);
  hSet = (key: string, field: string, value: string) => {
    const hash = this.hashes.get(key) ?? new Map<string, string>();
    this.hashes.set(key, hash.set(field, value));
    return Promise.resolve(1);
  };
  hGet = (key: string, field: string) =>
    Promise.resolve(this.hashes.get(key)?.get(field) ?? null);
  hLen = (key: string) => Promise.resolve(this.hashes.get(key)?.size ?? 0);
  hGetAll = (key: string) =>
    Promise.resolve(Object.fromEntries(this.hashes.get(key) ?? []));
  hDel = (key: string, fields: string | string[]) => {
    for (const field of [fields].flat()) this.hashes.get(key)?.delete(field);
    return Promise.resolve(1);
  };
  rPush = (key: string, value: string) => {
    this.lists.set(key, [...(this.lists.get(key) ?? []), value]);
    return Promise.resolve(1);
  };
  lTrim = () => Promise.resolve("OK");
  lPopCount = (key: string, count: number) =>
    Promise.resolve(this.lists.get(key)?.splice(0, count) ?? null);
}
