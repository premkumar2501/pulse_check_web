import { postJson } from "./httpSender.js";
import type {
  ChannelSender,
  DiscordChannelConfig,
} from "../types/channel.types.js";
import type { NotificationMessage } from "../utils/messageTemplates.js";

export const discordChannel: ChannelSender<DiscordChannelConfig> = {
  async send(payload: NotificationMessage, config: DiscordChannelConfig) {
    const fields = [
      ...(payload.monitor
        ? [
            { name: "Monitor", value: payload.monitor.name, inline: true },
            { name: "URL", value: payload.monitor.url, inline: false },
          ]
        : []),
      ...(payload.incident
        ? [
            { name: "Cause", value: payload.incident.cause, inline: true },
            {
              name: "Started (UTC)",
              value: payload.incident.startedAt,
              inline: false,
            },
            ...(payload.incident.durationSec === undefined
              ? []
              : [
                  {
                    name: "Duration",
                    value: `${payload.incident.durationSec} sec`,
                    inline: true,
                  },
                ]),
          ]
        : []),
    ];
    const color = payload.event === "incident_opened" ? 0xb91c1c : 0x15803d;
    const body = JSON.stringify({
      allowed_mentions: { parse: [] },
      embeds: [
        {
          title: payload.title,
          description: payload.event === "test" ? payload.text : undefined,
          color,
          fields,
          timestamp: payload.sentAt,
          url: payload.link,
        },
      ],
    });
    await postJson(config.webhookUrl, body);
  },
};
