import type { InternalAxiosRequestConfig } from "axios";
import axios from "axios";

import { getEphemeralKillmail, getEphemeralSequence } from ".";

const originalAdapter = axios.defaults.adapter;
let sent: InternalAxiosRequestConfig[];

beforeEach(() => {
  sent = [];
  // Stands in for the network, below everything the client does to a request.
  axios.defaults.adapter = (config) => {
    sent.push(config);
    return Promise.resolve({
      data: { sequence: 101162909 },
      status: 200,
      statusText: "OK",
      headers: {},
      config,
    });
  };
});

afterEach(() => {
  axios.defaults.adapter = originalAdapter;
});

describe("zkillboard-client", () => {
  it("reads the head of the feed", async () => {
    const response = await getEphemeralSequence();

    expect(response.data.sequence).toBe(101162909);
    expect(sent[0]?.url).toBe(
      "https://r2z2.zkillboard.com/ephemeral/sequence.json",
    );
  });

  it("puts the sequence in the file name", async () => {
    await getEphemeralKillmail(101162909);

    expect(sent[0]?.url).toBe(
      "https://r2z2.zkillboard.com/ephemeral/101162909.json",
    );
  });

  it("identifies itself, which zKillboard requires", async () => {
    await getEphemeralSequence();

    expect(sent[0]?.headers["User-Agent"]).toContain("JitaSpace");
  });

  it("keeps identifying itself when the caller adds options", async () => {
    await getEphemeralKillmail(1, {
      timeout: 5_000,
      headers: { "X-Test": "1" },
    });

    expect(sent[0]?.timeout).toBe(5_000);
    expect(sent[0]?.headers["X-Test"]).toBe("1");
    expect(sent[0]?.headers["User-Agent"]).toContain("JitaSpace");
  });
});
