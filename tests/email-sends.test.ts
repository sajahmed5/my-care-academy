import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every email to a company's people shows on the platform's Emails tab
 * (Ammara, 30 Dec 2026: the demo booking email didn't). An email gets there
 * through sendEmail's `record`; this reads the source for a send without one.
 */

/** These write their own email_log rows, with the company's id. */
const LOGS_ITSELF = new Set([
  "app/(marketing)/contact/actions.ts",
  "app/org/certificates/renewal-actions.ts",
  "app/org/nudge-actions.ts",
  "lib/assignment-email.ts",
  "lib/engine.ts",
  "lib/face-to-face-email.ts",
  "lib/feedback-email.ts",
  "lib/staff-audit-email.ts",
]);

/** The emails to our own inbox, which aren't a company's. */
const TO_US = /\bto: INBOX\b|inboxes/;

/** Built elsewhere in the same file, with its record in it. */
const BUILT_WITH_RECORD = new Set(["lib/reference-requests.ts"]);

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? files(path) : /\.tsx?$/.test(e.name) ? [path] : [];
  });
}

/** The call's text, from its name to the bracket that closes it. */
function callAt(source: string, at: number): string {
  let depth = 0;
  for (let i = source.indexOf("(", at); i < source.length; i += 1) {
    if (source[i] === "(") depth += 1;
    if (source[i] === ")" && (depth -= 1) === 0) return source.slice(at, i + 1);
  }
  return source.slice(at);
}

describe("every email to a company's people is recorded", () => {
  const sends = [...files("app"), ...files("lib")]
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f !== "lib/email.ts")
    .flatMap((file) => {
      const source = readFileSync(file, "utf8");
      return [...source.matchAll(/\bsendEmail(?:Batch)?\(/g)].map((m) => {
        const line = source.slice(0, m.index).split("\n").length;
        // The start of the line too: `inboxes.map((to) => sendEmail(...))`.
        const lineStart = source.lastIndexOf("\n", m.index) + 1;
        return { file, where: `${file}:${line}`, text: source.slice(lineStart, m.index) + callAt(source, m.index) };
      });
    });

  it("finds the sends", () => {
    expect(sends.length).toBeGreaterThan(30);
  });

  it("each has a record, logs itself, or goes to our own inbox", () => {
    const missing = sends.filter((s) => !/\brecord: /.test(s.text) && !TO_US.test(s.text) && !LOGS_ITSELF.has(s.file) && !BUILT_WITH_RECORD.has(s.file));
    expect(missing.map((s) => s.where)).toEqual([]);
  });

  it("the files that log themselves do, and the built ones carry a record", () => {
    for (const file of LOGS_ITSELF) expect(readFileSync(file, "utf8"), file).toContain('from("email_log")');
    for (const file of BUILT_WITH_RECORD) expect(readFileSync(file, "utf8"), file).toContain("record: {");
  });
});
