import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env.js";
import { ChannelDeliveryError, type ChannelSender, type EmailChannelConfig } from "../types/channel.types.js";
import type { NotificationMessage } from "../utils/messageTemplates.js";

let transporter: Transporter | undefined;

function getTransporter(): Transporter {
  if (transporter) return transporter;
  if (
    !env.SMTP_HOST ||
    !env.SMTP_USER ||
    !env.SMTP_PASS ||
    !env.SMTP_FROM
  ) {
    throw new ChannelDeliveryError("Email delivery is not configured.");
  }

  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
  });
  return transporter;
}

export const emailChannel: ChannelSender<EmailChannelConfig> = {
  async send(payload: NotificationMessage, config: EmailChannelConfig) {
    try {
      await getTransporter().sendMail({
        from: env.SMTP_FROM,
        to: config.to,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      });
    } catch (error: unknown) {
      if (error instanceof ChannelDeliveryError) throw error;
      console.error(error, "EMAIL SEND ERROR")
      throw new ChannelDeliveryError("Email delivery failed.");
    }
  },
};
