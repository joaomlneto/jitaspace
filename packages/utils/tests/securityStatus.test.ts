import { describe, expect, it } from "@jest/globals";

import {
  formatSecurityStatus,
  roundSecurityStatus,
  securityStatusBand,
} from "../src/securityStatus";

describe("roundSecurityStatus", () => {
  it.each<[number, number]>([
    [0.94, 0.9],
    [0.45, 0.5],
    [0.04, 0.1],
    [0, 0],
    [-0.7, 0],
  ])("rounds %p to %p", (securityStatus, expected) => {
    expect(roundSecurityStatus(securityStatus)).toBe(expected);
  });
});

describe("formatSecurityStatus", () => {
  it.each<[number, string]>([
    [1, "1.0"],
    [0.62, "0.6"],
    [-0.2, "0.0"],
    [0.01, "0.1"],
  ])("shows %p as %s", (securityStatus, expected) => {
    expect(formatSecurityStatus(securityStatus)).toBe(expected);
  });
});

describe("securityStatusBand", () => {
  it.each<[number, string]>([
    [1.0, "High-Sec"],
    [0.45, "High-Sec"],
    [0.44, "Low-Sec"],
    [0.1, "Low-Sec"],
    [0, "Null-Sec"],
    [-0.5, "Null-Sec"],
  ])("classifies %p as %s", (securityStatus, expected) => {
    expect(securityStatusBand(securityStatus)).toBe(expected);
  });
});
