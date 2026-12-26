import type {
  AxiosAdapter,
  AxiosResponse,
  InternalAxiosRequestConfig,
} from "axios";
import { afterEach, beforeEach, describe, expect, it } from "@jest/globals";
import { AxiosError } from "axios";

import {
  fetchSdeRecord,
  fetchSdeTable,
  fetchSdeText,
  getMapSolarSystemsRecord,
  getTranslationLanguagesRecord,
  getTypesRecord,
  SDE_BASE_URL,
  SDE_ROOT_URL,
  sdeAxios,
  SERVER_USER_AGENT,
  typesRecordSchema,
} from "../src";

/** Requests the client made, answered from `responses` by URL. */
let requests: InternalAxiosRequestConfig[] = [];
let responses: Record<string, { status: number; data: unknown }> = {};
const originalAdapter = sdeAxios.defaults.adapter;

const fakeAdapter: AxiosAdapter = (config) => {
  requests.push(config);
  const answer = responses[config.url ?? ""] ?? { status: 404, data: "" };
  const response: AxiosResponse = {
    data: answer.data,
    status: answer.status,
    statusText: answer.status === 200 ? "OK" : "Not Found",
    headers: {},
    config,
  };
  if (answer.status !== 200) {
    return Promise.reject(
      new AxiosError(
        `Request failed with status code ${answer.status}`,
        "ERR_BAD_REQUEST",
        config,
        undefined,
        response,
      ),
    );
  }
  return Promise.resolve(response);
};

const rifter = {
  typeID: 587,
  groupID: 25,
  name: { en: "Rifter", de: "Rifter" },
  published: true,
};

beforeEach(() => {
  requests = [];
  responses = {};
  sdeAxios.defaults.adapter = fakeAdapter;
});

afterEach(() => {
  sdeAxios.defaults.adapter = originalAdapter;
});

describe("the generated clients", () => {
  it("read a record from the current release, by key", async () => {
    responses["/types/587.json"] = { status: 200, data: rifter };
    await expect(getTypesRecord(587)).resolves.toEqual(rifter);
    expect(requests[0]).toMatchObject({
      method: "get",
      baseURL: SDE_BASE_URL,
      url: "/types/587.json",
    });
  });

  it("identify JitaSpace to CCP when run on the server", async () => {
    responses["/mapSolarSystems/30000142.json"] = {
      status: 200,
      data: { solarSystemID: 30000142 },
    };
    await getMapSolarSystemsRecord(30000142);
    expect(requests[0]?.headers.get("User-Agent")).toBe(SERVER_USER_AGENT);
  });

  it("take a string key where the table has one", async () => {
    responses["/translationLanguages/de.json"] = {
      status: 200,
      data: { language: "de" },
    };
    await expect(getTranslationLanguagesRecord("de")).resolves.toEqual({
      language: "de",
    });
  });

  it("reject a key the table does not have with its 404", async () => {
    await expect(getTypesRecord(1)).rejects.toMatchObject({
      response: { status: 404 },
    });
  });

  it("pass a caller's abort signal through", async () => {
    responses["/types/587.json"] = { status: 200, data: rifter };
    const controller = new AbortController();
    await getTypesRecord(587, { signal: controller.signal });
    expect(requests[0]?.signal).toBe(controller.signal);
  });
});

describe("the generated schemas", () => {
  it("accept a record shaped as the SDE publishes it", () => {
    expect(typesRecordSchema.parse(rifter)).toEqual(rifter);
  });

  it("reject a record missing a required field", () => {
    expect(() => typesRecordSchema.parse({ typeID: 587 })).toThrow();
  });
});

describe("fetchSdeRecord", () => {
  it("reads a record of the table it is given", async () => {
    responses["/types/587.json"] = { status: 200, data: rifter };
    const controller = new AbortController();
    await expect(
      fetchSdeRecord("types", 587, controller.signal),
    ).resolves.toEqual(rifter);
    expect(requests[0]?.signal).toBe(controller.signal);
  });

  it("escapes a string key", async () => {
    responses["/translationLanguages/zh%2Fhans.json"] = {
      status: 200,
      data: { language: "zh/hans" },
    };
    await fetchSdeRecord("translationLanguages", "zh/hans");
    expect(requests[0]?.url).toBe("/translationLanguages/zh%2Fhans.json");
  });
});

describe("fetchSdeTable", () => {
  it("parses a whole table from JSON Lines, skipping blank lines", async () => {
    responses["/mapRegions.jsonl"] = {
      status: 200,
      data: '{"regionID":10000002}\n\n{"regionID":10000043}\n',
    };
    await expect(fetchSdeTable("mapRegions")).resolves.toEqual([
      { regionID: 10000002 },
      { regionID: 10000043 },
    ]);
    expect(requests[0]).toMatchObject({ responseType: "text" });
  });
});

describe("fetchSdeText", () => {
  it("reads any file under the root, as text", async () => {
    responses["/20261217T111834Z/types.schema.json"] = {
      status: 200,
      data: "{}",
    };
    await expect(
      fetchSdeText("20261217T111834Z/types.schema.json"),
    ).resolves.toBe("{}");
    expect(requests[0]).toMatchObject({
      baseURL: SDE_ROOT_URL,
      url: "/20261217T111834Z/types.schema.json",
      responseType: "text",
    });
    expect(requests[0]?.headers.get("User-Agent")).toBe(SERVER_USER_AGENT);
  });

  it("rejects a path that does not exist with its 404", async () => {
    await expect(fetchSdeText("20200101T000000Z/")).rejects.toMatchObject({
      response: { status: 404 },
    });
  });

  it.each([
    "../ccp/",
    "latest/../../x",
    "/etc/passwd",
    "latest?x=1",
    "https://example.com/",
    "",
  ])("refuses %j without a request", async (path) => {
    await expect(fetchSdeText(path)).rejects.toThrow("Not an SDE path");
    expect(requests).toHaveLength(0);
  });
});
