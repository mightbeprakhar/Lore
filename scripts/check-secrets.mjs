// Run before pushing. Fails if a file in git looks like it holds a key,
// an env file, or an exported diary.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);

const badNames = [/(^|\/)\.env(?!\.example$)/, /\.(pem|key|p12)$/, /\.zip$/, /(^|\/)\.claude\//, /(^|\/)(CLAUDE|AGENTS)\.md$/];
const badText = [
  /sb_secret_[A-Za-z0-9_-]{10,}/,
  /eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\./,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /^(SUPABASE_SECRET_KEY|VAPID_PRIVATE_KEY|JOB_SECRET|SMTP_PASSWORD)=\S+/m,
];

const problems = files.flatMap((file) => {
  if (badNames.some((pattern) => pattern.test(file))) return [`${file}: this file shouldn't be in git`];
  const text = readFileSync(file, "latin1");
  return badText.some((pattern) => pattern.test(text)) ? [`${file}: looks like it contains a key`] : [];
});

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Checked ${files.length} files. No keys, env files or exports found.`);
