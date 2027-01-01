import "server-only";
import nodemailer from "nodemailer";
import { app } from "@/config/app";
import { env } from "./env";
import { letterMessage, reminderMessage } from "./messages";

export interface EmailJob {
  deliveryId: string;
  to: string;
  isLetter: boolean;
}

export async function sendEmail({ deliveryId, to, isLetter }: EmailJob): Promise<void> {
  const { subject, text, path } = isLetter ? letterMessage : reminderMessage;
  const url = new URL(path, env("APP_URL"));
  const port = Number(process.env.SMTP_PORT || 587);

  const mailer = nodemailer.createTransport({
    host: env("SMTP_HOST"),
    port,
    secure: port === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: env("SMTP_PASSWORD") } : undefined,
    connectionTimeout: 10_000,
    socketTimeout: 10_000,
  });
  await mailer.sendMail({
    from: { name: app.name, address: env("EMAIL_FROM") },
    to,
    subject,
    text: `${text}\n\n${url}\n`,
    // The same id on every try, so an inbox can spot a repeat.
    messageId: `<${deliveryId}@${url.hostname}>`,
  });
}
