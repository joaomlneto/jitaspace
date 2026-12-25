import type { CommandDefinition, DiscordMessage } from "./types";

const API_BASE = "https://discord.com/api/v10";

/** A failed Discord API call, with Discord's own error code when it sent one. */
export class DiscordApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: number | undefined,
    message: string,
  ) {
    super(message);
    this.name = "DiscordApiError";
  }
}

export interface CreateDiscordRestOptions {
  /** The bot token, from the developer portal. */
  botToken: string;
  /** Replaces the global fetch; for tests. */
  fetch?: typeof fetch;
}

/**
 * The few Discord REST calls the bot makes. Every message is sent with
 * mentions disabled, so text that reaches a message (a job's error, a commit
 * title) can never ping anyone.
 */
export function createDiscordRest({
  botToken,
  fetch: fetchImpl = fetch,
}: CreateDiscordRestOptions) {
  const request = async <T>(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<T> => {
    const response = await fetchImpl(`${API_BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bot ${botToken}`,
        "Content-Type": "application/json",
        "User-Agent": "DiscordBot (https://www.jita.space, 1) JitaSpace",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      let code: number | undefined;
      let message = response.statusText;
      try {
        const error = (await response.json()) as {
          code?: number;
          message?: string;
        };
        code = error.code;
        message = error.message ?? message;
      } catch {
        // Not JSON; keep the status text.
      }
      throw new DiscordApiError(
        response.status,
        code,
        `Discord ${method} ${path} failed (${response.status}): ${message}`,
      );
    }
    return (await response.json()) as T;
  };

  return {
    createMessage: (channelId: string, message: DiscordMessage) =>
      request<{ id: string }>("POST", `/channels/${channelId}/messages`, {
        ...message,
        allowed_mentions: { parse: [] },
      }),

    /**
     * Replaces the application's commands: globally, or in one server when
     * `guildId` is given. Commands missing from the list are deleted.
     */
    putCommands: (
      applicationId: string,
      commands: CommandDefinition[],
      guildId?: string,
    ) =>
      request<{ id: string; name: string }[]>(
        "PUT",
        guildId
          ? `/applications/${applicationId}/guilds/${guildId}/commands`
          : `/applications/${applicationId}/commands`,
        commands,
      ),
  };
}

export type DiscordRest = ReturnType<typeof createDiscordRest>;
