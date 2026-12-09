import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "./password";

describe("password helpers", () => {
  it("verifies a password against its own hash", async () => {
    const hash = await hashPassword("S3cur3-P@ssword!");
    expect(hash).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    await expect(verifyPassword("S3cur3-P@ssword!", hash)).resolves.toBe(true);
  });

  it("rejects an incorrect password", async () => {
    const hash = await hashPassword("correct-horse-battery-staple");
    await expect(verifyPassword("wrong-password", hash)).resolves.toBe(false);
  });

  it("produces distinct salted hashes for the same password", async () => {
    const first = await hashPassword("identical-password");
    const second = await hashPassword("identical-password");
    expect(first).not.toBe(second);
    expect(first.split(":")[0]).not.toBe(second.split(":")[0]);
    await expect(verifyPassword("identical-password", first)).resolves.toBe(true);
    await expect(verifyPassword("identical-password", second)).resolves.toBe(true);
  });

  it("returns false for malformed or mismatched-length stored hashes", async () => {
    await expect(verifyPassword("secret", "not-a-valid-hash")).resolves.toBe(false);
    await expect(verifyPassword("secret", ":abcd")).resolves.toBe(false);
    await expect(verifyPassword("secret", "deadbeef:")).resolves.toBe(false);
    await expect(verifyPassword("secret", "0123456789abcdef0123456789abcdef:abcd")).resolves.toBe(false);
  });
});
