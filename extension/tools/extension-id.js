import { createHash } from "node:crypto";

/**
 * Chrome's extension ID for a manifest `key` (base64 of the public key's DER bytes):
 * the first 32 hex characters of its SHA-256, with 0-f written as a-p.
 * A tool for tests and docs; the extension itself never loads this file.
 */
export function extensionId(publicKeyBase64) {
  const hex = createHash("sha256").update(Buffer.from(publicKeyBase64, "base64")).digest("hex").slice(0, 32);
  return [...hex].map((digit) => String.fromCharCode(97 + parseInt(digit, 16))).join("");
}
