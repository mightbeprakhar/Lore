// Reads the local email inbox (Mailpit).
const INBOX = "http://127.0.0.1:54324/api/v1";

export interface Email {
  subject: string;
  text: string;
  html: string;
}

/** Every email sent to an address, newest first. */
export async function emailsTo(address: string): Promise<Email[]> {
  const query = encodeURIComponent(`to:"${address}"`);
  const { messages } = await (await fetch(`${INBOX}/search?query=${query}`)).json();
  return Promise.all(
    messages.map(async ({ ID }: { ID: string }) => {
      const message = await (await fetch(`${INBOX}/message/${ID}`)).json();
      return { subject: message.Subject, text: message.Text, html: message.HTML };
    }),
  );
}
