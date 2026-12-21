import { postJson } from "./httpSender.js";
import type {
  ChannelSender,
  SlackChannelConfig,
} from "../types/channel.types.js";
import type { NotificationMessage } from "../utils/messageTemplates.js";

export const slackChannel: ChannelSender<SlackChannelConfig> = {
  async send(payload: NotificationMessage, config: SlackChannelConfig) {
    const color = payload.event === "incident_opened" || payload.event === "ssl_expired"
      ? "#B91C1C"
      : payload.event === "ssl_expiring"
        ? "#B45309"
        : "#15803D";
    const fields = [
      ...(payload.monitor
        ? [
            {
              type: "plain_text",
              text: `Monitor\n${payload.monitor.name}`,
            },
            { type: "plain_text", text: `${payload.ssl ? "Hostname" : "URL"}\n${payload.monitor.url}` },
          ]
        : []),
      ...(payload.incident
        ? [
            {
              type: "plain_text",
              text: `Cause\n${payload.incident.cause}`,
            },
            {
              type: "plain_text",
              text: `Started\n${payload.incident.startedAt}`,
            },
            ...(payload.incident.durationSec === undefined
              ? []
              : [
                  {
                    type: "plain_text",
                    text: `Duration\n${payload.incident.durationSec} sec`,
                  },
                ]),
          ]
        : []),
      ...(payload.ssl
        ? [
            { type: "plain_text", text: `Expires (UTC)\n${payload.ssl.validTo}` },
            { type: "plain_text", text: `Days remaining\n${payload.ssl.daysRemaining}` },
            ...(payload.ssl.issuer ? [{ type: "plain_text", text: `Issuer\n${payload.ssl.issuer}` }] : []),
          ]
        : []),
    ];
    const body = JSON.stringify({
      attachments: [
        {
          color,
          blocks: [
            {
              type: "header",
              text: { type: "plain_text", text: payload.title },
            },
            ...(fields.length > 0
              ? [{ type: "section", fields }]
              : [{ type: "section", text: { type: "plain_text", text: payload.text } }]),
            {
              type: "actions",
              elements: [
                {
                  type: "button",
                  text: { type: "plain_text", text: "View monitor" },
                  url: payload.link,
                },
              ],
            },
          ],
        },
      ],
    });
    await postJson(config.webhookUrl, body);
  },
};
