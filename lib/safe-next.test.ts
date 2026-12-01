import { describe, expect, it } from "vitest";
import { safeNext } from "./safe-next";

const BACKSLASH = String.fromCharCode(92);

describe("safeNext", () => {
  it("keeps paths on this site", () => {
    expect(safeNext("/admin")).toBe("/admin");
    expect(safeNext("/e/midnight-bloom/queue?type=1&qty=2")).toBe("/e/midnight-bloom/queue?type=1&qty=2");
  });

  it("rejects anything that leaves the site", () => {
    for (const bad of [
      "//evil.com",
      `/${BACKSLASH}evil.com`, // browsers read "/\evil.com" as "//evil.com"
      `/${BACKSLASH}/evil.com`,
      `${BACKSLASH}evil.com`,
      "https://evil.com",
      "evil.com",
      " //evil.com",
      "/\r\n/evil.com",
      "",
      null,
      5,
    ]) {
      expect(safeNext(bad), JSON.stringify(bad)).toBeNull();
    }
  });
});
