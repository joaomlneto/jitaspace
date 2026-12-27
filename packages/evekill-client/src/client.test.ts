import type { InternalAxiosRequestConfig } from "axios";
import axios from "axios";

import { alliance, killmail } from ".";

let sent: InternalAxiosRequestConfig[];
const originalAdapter = axios.defaults.adapter;

beforeEach(() => {
  sent = [];
  // Stands in for the network, below everything the client does to a request.
  axios.defaults.adapter = (config) => {
    sent.push(config);
    const headers = {};
    return Promise.resolve({
      data: {},
      status: 200,
      statusText: "",
      headers,
      config,
    });
  };
});

afterEach(() => {
  axios.defaults.adapter = originalAdapter;
});

describe("evekill-client", () => {
  // The published spec does not declare this operation's `id`; see
  // scripts/declare-path-parameters.jq.
  it("puts the id in the address, under /api", async () => {
    await alliance("99000006");
    expect(sent[0]?.url).toBe("https://eve-kill.com/api/alliances/99000006");
  });

  it("identifies itself, also when the caller sets other headers", async () => {
    await killmail("1", { headers: { "X-Test": "1" } });
    expect(sent[0]?.headers["X-Test"]).toBe("1");
    expect(sent[0]?.headers["User-Agent"]).toContain("JitaSpace");
  });
});
