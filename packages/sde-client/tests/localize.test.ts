import { describe, expect, it } from "@jest/globals";

import {
  asteroidBeltName,
  localizeRecord,
  localizeText,
  moonName,
  planetName,
  sdeLanguage,
  stargateName,
  starName,
  toRomanNumeral,
} from "../src";

describe("localisation", () => {
  it("maps ESI's Accept-Language to an SDE language, else English", () => {
    expect(sdeLanguage("de")).toBe("de");
    expect(sdeLanguage("fr-FR")).toBe("fr");
    expect(sdeLanguage("zh_CN")).toBe("zh");
    expect(sdeLanguage("pt")).toBe("en");
    expect(sdeLanguage(undefined)).toBe("en");
  });

  it("falls back to English for a language a string lacks", () => {
    expect(localizeText({ en: "Rifter", de: "Rifter (de)" }, "de")).toBe(
      "Rifter (de)",
    );
    expect(localizeText({ en: "Rifter" }, "ja")).toBe("Rifter");
  });

  it("resolves only localized fields, falling back to English", () => {
    expect(
      localizeRecord(
        {
          id: 1,
          name: { en: "Rifter", de: "Rifter (de)" },
          description: { en: "A frigate" },
          position: { x: 1, y: 2, z: 3 },
          ids: [1, 2],
          missing: null,
        },
        "de",
      ),
    ).toEqual({
      id: 1,
      name: "Rifter (de)",
      description: "A frigate",
      position: { x: 1, y: 2, z: 3 },
      ids: [1, 2],
      missing: null,
    });
  });
});

describe("celestial names", () => {
  it("writes celestial indices in Roman numerals", () => {
    expect([1, 4, 9, 11, 14, 40, 1994].map(toRomanNumeral)).toEqual([
      "I",
      "IV",
      "IX",
      "XI",
      "XIV",
      "XL",
      "MCMXCIV",
    ]);
  });

  it("names celestials as EVE does", () => {
    expect(planetName("Jita", 4)).toBe("Jita IV");
    expect(moonName("Jita", 4, 4)).toBe("Jita IV - Moon 4");
    expect(asteroidBeltName("Jita", 1, 1)).toBe("Jita I - Asteroid Belt 1");
    expect(starName("Jita")).toBe("Jita - Star");
    // Named after where it leads, not where it is.
    expect(stargateName("Maurasi")).toBe("Stargate (Maurasi)");
  });
});
