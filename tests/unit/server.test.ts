// @vitest-environment node
import { execFileSync } from "node:child_process";
import { createECDH, createHmac, randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { Agent, createServer } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import { generateVAPIDKeys } from "web-push";
import { isSignedByDatabase } from "@/lib/server/jobSignature";
import { deliverPush, isPushService } from "@/lib/server/push";

test("only a fresh request signed with the secret can start the job", () => {
  const now = Date.now();
  const headers = (time: number, secret: string) => {
    const stamp = String(Math.floor(time / 1000));
    const signature = createHmac("sha256", secret).update(stamp).digest("hex");
    return new Headers({ "x-lore-time": stamp, "x-lore-signature": signature });
  };
  expect(isSignedByDatabase(headers(now, "right"), "right", now)).toBe(true);
  expect(isSignedByDatabase(headers(now, "wrong"), "right", now)).toBe(false);
  expect(isSignedByDatabase(headers(now - 10 * 60_000, "right"), "right", now)).toBe(false);
  expect(isSignedByDatabase(new Headers(), "right", now)).toBe(false);
  expect(isSignedByDatabase(new Headers({ "x-lore-time": "abc", "x-lore-signature": "zz" }), "right", now)).toBe(false);
});

test("the server only contacts real push services", () => {
  expect(isPushService("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
  expect(isPushService("https://web.push.apple.com/abc")).toBe(true);
  for (const endpoint of [
    "http://fcm.googleapis.com/x",
    "https://127.0.0.1/x",
    "https://evil.example/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.example/x",
    "https://fcm.googleapis.com:8443/x",
    "https://evilpush.apple.com.example/x",
    "nonsense",
  ]) {
    expect(isPushService(endpoint), endpoint).toBe(false);
  }
});

test("a push is encrypted for the device, and says only that a letter is ready", async () => {
  const vapid = generateVAPIDKeys();
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", vapid.publicKey);
  vi.stubEnv("VAPID_PRIVATE_KEY", vapid.privateKey);
  vi.stubEnv("VAPID_SUBJECT", "mailto:test@example.com");

  // A stand-in push service on this computer, with its own certificate.
  const folder = mkdtempSync(join(tmpdir(), "lore-push-"));
  const [key, cert] = [join(folder, "key.pem"), join(folder, "cert.pem")];
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore" });
  let received = Buffer.alloc(0);
  let status = 201;
  const service = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    received = Buffer.concat(chunks);
    response.writeHead(status).end();
  });
  await new Promise<void>((done) => service.listen(0, done));

  const keys = createECDH("prime256v1");
  keys.generateKeys();
  const auth = randomBytes(16);
  const agent = new Agent({ ca: readFileSync(cert) });
  const job = {
    deliveryId: "00000000-0000-4000-8000-000000000000",
    device: {
      id: "1",
      endpoint: `https://localhost:${(service.address() as AddressInfo).port}/send/1`,
      p256dh: keys.getPublicKey("base64url"),
      auth: auth.toString("base64url"),
    },
    isLetter: true,
  };

  expect(await deliverPush(job, agent)).toBe("sent");
  expect(received.toString("latin1")).not.toContain("letter");
  const message = JSON.parse(await decrypt(received, keys, auth));
  expect(message).toEqual({
    title: "Lore",
    body: "A letter you wrote to your future self is ready to read.",
    path: "/letters",
    tag: job.deliveryId,
  });

  status = 410;
  expect(await deliverPush(job, agent)).toBe("gone");
  status = 500;
  expect(await deliverPush(job, agent)).toBe("failed");

  service.close();
  agent.destroy();
  rmSync(folder, { recursive: true });
  vi.unstubAllEnvs();
});

/** What a browser does with an incoming push (RFC 8291 and RFC 8188). */
async function decrypt(message: Buffer, keys: ReturnType<typeof createECDH>, auth: Buffer): Promise<string> {
  const { createDecipheriv, hkdfSync } = await import("node:crypto");
  const salt = message.subarray(0, 16);
  const keyLength = message[20];
  const senderKey = message.subarray(21, 21 + keyLength);
  const body = message.subarray(21 + keyLength);
  const info = Buffer.concat([Buffer.from("WebPush: info\0"), keys.getPublicKey(), senderKey]);
  const secret = Buffer.from(hkdfSync("sha256", keys.computeSecret(senderKey), auth, info, 32));
  const contentKey = Buffer.from(hkdfSync("sha256", secret, salt, "Content-Encoding: aes128gcm\0", 16));
  const nonce = Buffer.from(hkdfSync("sha256", secret, salt, "Content-Encoding: nonce\0", 12));
  const decipher = createDecipheriv("aes-128-gcm", contentKey, nonce);
  decipher.setAuthTag(body.subarray(-16));
  const plain = Buffer.concat([decipher.update(body.subarray(0, -16)), decipher.final()]);
  return plain.subarray(0, plain.lastIndexOf(2)).toString();
}
