import { createHash, randomBytes } from "node:crypto";

export function sha256(value: string) {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function randomSecret(bytes = 32) {
  return randomBytes(bytes).toString("base64url");
}

export function customerCookieName(slug: string) {
  return `mw_customer_${slug.replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

// India-first MVP: accept 10-digit Indian mobile numbers or +91-prefixed numbers.
export function normalizeIndianMobile(input: string): string | null {
  const digits = input.replace(/[^0-9]/g, "");
  let national = digits;
  if (digits.length === 12 && digits.startsWith("91")) national = digits.slice(2);
  if (national.length !== 10 || !/^[6-9]\d{9}$/.test(national)) return null;
  return `+91${national}`;
}

export function jsonError(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}
