import { describe, expect, it, jest } from "@jest/globals";

import type { CommandDefinition } from "../types";
import { ADMIN_GUILD_COMMANDS, GLOBAL_COMMANDS } from "../commands";
import {
  commandNames,
  commandsFingerprint,
  registerCommands,
} from "../register";

const SCOPES = { applicationId: "111", guildId: "222" };

describe("commandsFingerprint", () => {
  it("is stable for the same commands and scopes", () => {
    expect(commandsFingerprint(SCOPES)).toBe(commandsFingerprint(SCOPES));
    expect(commandsFingerprint(SCOPES)).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes with where the commands are registered", () => {
    // A new admin server, or a second bot, needs its own registration.
    expect(commandsFingerprint({ ...SCOPES, guildId: "333" })).not.toBe(
      commandsFingerprint(SCOPES),
    );
    expect(commandsFingerprint({ ...SCOPES, applicationId: "444" })).not.toBe(
      commandsFingerprint(SCOPES),
    );
  });
});

describe("registerCommands", () => {
  it("replaces the global and the admin server's commands", async () => {
    const putCommands = jest.fn(
      (
        _applicationId: string,
        commands: CommandDefinition[],
        _guildId?: string,
      ) =>
        Promise.resolve(
          commands.map((command, i) => ({ id: String(i), name: command.name })),
        ),
    );

    const result = await registerCommands({ putCommands }, SCOPES);

    expect(putCommands).toHaveBeenCalledWith("111", GLOBAL_COMMANDS);
    expect(putCommands).toHaveBeenCalledWith(
      "111",
      ADMIN_GUILD_COMMANDS,
      "222",
    );
    expect(result).toEqual({
      global: GLOBAL_COMMANDS.map((command) => command.name),
      guild: ADMIN_GUILD_COMMANDS.map((command) => command.name),
    });
  });
});

describe("commandNames", () => {
  it("lists names as Discord shows them", () => {
    expect(commandNames(["type", "subscribe"])).toBe("/type, /subscribe");
    expect(commandNames([])).toBe("");
  });
});
