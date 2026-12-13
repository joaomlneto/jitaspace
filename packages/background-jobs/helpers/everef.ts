/**
 * Reads EVE Ref's archive (https://data.everef.net). Requests go one at a
 * time: EVE Ref answers bursts with 429s.
 */
import { Readable } from "node:stream";
import type { ReadableStream as NodeWebReadableStream } from "node:stream/web";
import tar from "tar-stream";
import bz2 from "unbzip2-stream";
import * as xz from "xz-decompress";

import { EVEREF_USER_AGENT } from "../utils/downloadFile.ts";

/** How long to keep trying one request, and how long each attempt may take. */
export interface EveRefRequestPolicy {
  attempts: number;
  /** For the whole attempt: the request and reading its body. */
  timeoutMs: number;
}

/**
 * For an import, which has hours: wait out whatever EVE Ref throws at it
 * rather than fail a run.
 */
export const PATIENT_EVEREF_REQUESTS: EveRefRequestPolicy = {
  attempts: 6,
  timeoutMs: 120_000,
};

/**
 * For a frequent poll: give up fast, and leave the rest to the next run
 * rather than hold up the work the poll shares a run with.
 */
export const QUICK_EVEREF_REQUESTS: EveRefRequestPolicy = {
  attempts: 2,
  timeoutMs: 30_000,
};

/**
 * Reading a yearly tarball means downloading over 100 MB and decompressing it
 * in JavaScript: ~90 s on a fast laptop, so far longer on a 1-vCPU machine.
 */
export const EVEREF_ARCHIVE_REQUESTS: EveRefRequestPolicy = {
  attempts: 6,
  timeoutMs: 30 * 60_000,
};

/** A directory's index.json. A file's etag changes when its content does. */
export interface EveRefIndex {
  directories?: { name: string; index_url: string }[];
  files?: { name: string; url: string; etag?: string }[];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A response EVE Ref answered with an error status. */
class EveRefHttpError extends Error {
  constructor(
    url: string,
    readonly response: Response,
  ) {
    super(`EVE Ref ${url}: ${response.status} ${response.statusText}`);
  }

  /** A 429 or a 5xx: worth waiting out. A 404 is not. */
  get retryable() {
    return this.response.status === 429 || this.response.status >= 500;
  }
}

/** As long as EVE Ref's Retry-After says, else exponential backoff. */
const retryDelayMs = (http: EveRefHttpError | null, attempt: number) => {
  const retryAfter = Number(http?.response.headers.get("retry-after"));
  return Number.isFinite(retryAfter) && retryAfter > 0
    ? retryAfter * 1000
    : 2 ** attempt * 1000;
};

/**
 * GETs from EVE Ref and reads the response with `read`, retrying the whole of
 * it on a 429 or a 5xx (waiting as long as Retry-After says, else backing off)
 * and on a connection that drops before the body is read (EVE Ref's CDN
 * sometimes closes one mid-file). Fails on anything else, and once `policy`'s
 * attempts are spent: a file that cannot be read must never be mistaken for a
 * gap in the data.
 */
export async function fetchEveRef<T>(
  url: string,
  policy: EveRefRequestPolicy,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      // One attempt at a time, by design: each retry waits on the last.
      const response = await fetch(url, {
        headers: { "User-Agent": EVEREF_USER_AGENT },
        signal: AbortSignal.timeout(policy.timeoutMs),
      }); // NOSONAR: retries are sequential
      if (!response.ok) throw new EveRefHttpError(url, response);
      return await read(response); // NOSONAR: retries are sequential
    } catch (error) {
      const http = error instanceof EveRefHttpError ? error : null;
      if ((http && !http.retryable) || attempt >= policy.attempts) throw error;
      await http?.response.body?.cancel(); // NOSONAR: retries are sequential
      await sleep(retryDelayMs(http, attempt)); // NOSONAR: retries are sequential
    }
  }
}

export const fetchEveRefIndex = (url: string, policy: EveRefRequestPolicy) =>
  fetchEveRef(
    url,
    policy,
    async (response) => (await response.json()) as EveRefIndex,
  );

export const toNodeStream = (response: Response) => {
  if (response.body === null) throw new Error(`EVE Ref: empty body`);
  // `response.body` is the DOM ReadableStream; at runtime it is the object
  // `Readable.fromWeb` expects.
  return Readable.fromWeb(response.body as NodeWebReadableStream<Uint8Array>);
};

/** Decompresses a bzip2 stream into one buffer. */
export const bunzip2 = (source: Readable) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    const decompress = bz2();
    source.on("error", reject);
    decompress.on("error", reject);
    decompress.on("data", (chunk: Buffer) => chunks.push(chunk));
    decompress.on("end", () => resolve(Buffer.concat(chunks)));
    source.pipe(decompress);
  });

/** Reads a bzip2'd response body. */
export const readBz2 = (response: Response) => bunzip2(toNodeStream(response));

/** "2017-12-27T02:00:02" or "2026-10-09_00-40-05" in a file name, as UTC. */
export const snapshotTimeFromName = (name: string): Date | null => {
  const match = /(\d{4}-\d\d-\d\d)[T_](\d\d)[:-](\d\d)[:-](\d\d)/.exec(name);
  if (!match) return null;
  const [, day, h, m, s] = match;
  return new Date(`${day}T${h}:${m}:${s}Z`);
};

/**
 * A part of one of EVE Ref's archives of an ESI endpoint
 * (https://data.everef.net/<archive>/history/): a .tar.xz per past year, then
 * a directory per day. Its `key`, a year ("2025") or a day ("2026-12-10"),
 * sorts the parts oldest first.
 */
export interface EveRefHistoryPart {
  kind: "year" | "day";
  key: string;
  /** The tarball, or the day's index.json. */
  url: string;
}

/** Every part of an EVE Ref history archive, oldest first. */
export async function listEveRefHistory(
  archive: string,
): Promise<EveRefHistoryPart[]> {
  const root = await fetchEveRefIndex(
    `https://data.everef.net/${archive}/history/index.json`,
    PATIENT_EVEREF_REQUESTS,
  );
  const parts: EveRefHistoryPart[] = (root.files ?? []).flatMap((file) => {
    const year = /-(\d{4})\.tar\.xz$/.exec(file.name)?.[1];
    return year ? [{ kind: "year" as const, key: year, url: file.url }] : [];
  });
  for (const year of root.directories ?? []) {
    const index = await fetchEveRefIndex(
      year.index_url,
      PATIENT_EVEREF_REQUESTS,
    ); // NOSONAR: one request at a time
    for (const dir of index.directories ?? []) {
      if (/^\d{4}-\d\d-\d\d$/.test(dir.name)) {
        parts.push({ kind: "day", key: dir.name, url: dir.index_url });
      }
    }
  }
  return parts.sort((a, b) => (a.key < b.key ? -1 : +(a.key > b.key)));
}

// The package is CommonJS with exports Node cannot name statically, so under
// native ESM they arrive on `default` instead.
const { XzReadableStream } = ("default" in xz ? xz.default : xz) as typeof xz;

/**
 * Streams a .tar.xz response body one file at a time, in the tarball's order.
 * `select` is asked about each file by name and returns what to do with its
 * content, or null to skip it; a file whose name ends in .bz2 is decompressed
 * first. The next file waits for the handler to settle.
 */
export function eachTarXzFile(
  response: Response,
  select: (name: string) => ((content: Buffer) => Promise<void>) | null,
) {
  if (response.body === null) throw new Error("EVE Ref: empty body");
  const source = Readable.fromWeb(
    new XzReadableStream(
      response.body,
    ) as unknown as NodeWebReadableStream<Uint8Array>,
  );
  const extract = tar.extract();
  return new Promise<void>((resolve, reject) => {
    source.on("error", reject);
    extract.on("error", reject);
    extract.on("entry", (header, stream, next) => {
      const handle = header.type === "file" ? select(header.name) : null;
      if (handle === null) {
        stream.on("end", () => next());
        stream.resume();
        return;
      }
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("error", reject);
      stream.on("end", () => {
        const content = Buffer.concat(chunks);
        (header.name.endsWith(".bz2")
          ? bunzip2(Readable.from([content]))
          : Promise.resolve(content)
        )
          .then(handle)
          .then(() => next(), reject);
      });
    });
    extract.on("finish", resolve);
    source.pipe(extract);
  });
}

/** Parses JSON, or null for anything else: an archived error page. */
export const parseJsonOrNull = (json: Buffer): unknown => {
  try {
    return JSON.parse(json.toString("utf8"));
  } catch {
    return null;
  }
};
