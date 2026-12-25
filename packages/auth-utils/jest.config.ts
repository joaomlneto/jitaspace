import type { Config } from "jest";

const config: Config = {
  testEnvironment: "node",
  testMatch: ["<rootDir>/tests/**/*.test.ts"],
  transform: {
    // Also transform .js so the ESM-only `jose` and `@noble/hashes` dependencies (carved
    // out of transformIgnorePatterns below) are compiled to CommonJS for Jest.
    "^.+\\.[jt]sx?$": [
      "@swc/jest",
      {
        jsc: {
          target: "es2022",
          parser: { syntax: "typescript", tsx: false },
        },
        module: { type: "commonjs" },
      },
    ],
  },
  // `jose` and `@noble/*` ship ESM only; let them through the transform instead
  // of ignoring them.
  transformIgnorePatterns: [
    "/node_modules/(?!(\\.pnpm/.*?)?(@jitaspace|@noble|jose))",
  ],
  collectCoverage: true,
  coverageDirectory: "coverage",
  coverageReporters: ["lcov", "text"],
  clearMocks: true,
  restoreMocks: true,
};

export default config;
