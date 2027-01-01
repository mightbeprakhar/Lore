// Every word that is ever sent out by email or push. None of it comes from
// anything a person wrote.
import "server-only";
import { app } from "@/config/app";

interface Message {
  subject: string;
  text: string;
  /** Where the link or notification leads. */
  path: string;
}

export const letterMessage: Message = {
  subject: "A letter is ready",
  text: "A letter you wrote to your future self is ready to read.",
  path: "/letters",
};

export const reminderMessage: Message = {
  subject: "A moment to write",
  text: `If you'd like to add to your story, ${app.name} is here. You can change or turn off reminders in Settings.`,
  path: "/write",
};
