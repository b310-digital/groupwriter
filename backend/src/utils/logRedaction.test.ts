import { describe, expect, it, vi } from "vitest";
import { Prisma } from "../../generated/prisma/client";
import {
  installLogRedaction,
  redactLogArgument,
  redactText,
} from "./logRedaction";

const ID = "3f2b8c1e-7a4d-4e9b-9c55-0d1e2f3a4b5c";

describe("redactText", () => {
  it("redacts ids and modification secrets", () => {
    expect(redactText(`while handling ${ID.toUpperCase()}, ${ID}`)).toBe(
      "while handling [redacted-id], [redacted-id]",
    );
  });

  it("redacts credentials in urls", () => {
    expect(redactText("postgresql://user:p@ss@db:5432/app")).toBe(
      "postgresql://[redacted]@db:5432/app",
    );
  });

  it("redacts JSON web tokens", () => {
    expect(redactText("person_id=eyJhbGci.eyJwaWQi.c2ln-_x")).toBe(
      "person_id=[redacted-token]",
    );
  });

  it("truncates long text", () => {
    expect(redactText("a".repeat(5000)).length).toBeLessThan(2100);
  });

  it("keeps harmless text", () => {
    expect(redactText("Deleted 3 documents.")).toBe("Deleted 3 documents.");
  });
});

describe("redactLogArgument", () => {
  it("omits objects and arrays", () => {
    expect(redactLogArgument({ modificationSecret: "x" })).toBe(
      "[object omitted]",
    );
    expect(redactLogArgument(["x"])).toBe("[object omitted]");
  });

  it("keeps primitives", () => {
    expect([3, true, null, undefined].map(redactLogArgument)).toEqual([
      3,
      true,
      null,
      undefined,
    ]);
  });

  it("keeps name, code, message and stack of an error but no other property", () => {
    const error = Object.assign(new Error(`No file ${ID}`), {
      code: "ENOENT",
      Key: "bucket-key",
    });

    const result = redactLogArgument(error) as string;

    expect(result).toContain("Error (ENOENT): No file [redacted-id]");
    expect(result).toContain("logRedaction.test.ts");
    expect(result).not.toContain(ID);
    expect(result).not.toContain("bucket-key");
  });

  it("redacts the message of prisma errors, also as a cause", () => {
    const cause = new Prisma.PrismaClientKnownRequestError(
      "ownerExternalId: owner-1",
      { code: "P2002", clientVersion: "7", meta: { owner: "owner-1" } },
    );

    const result = redactLogArgument(new Error("failed", { cause })) as string;

    expect(result).toContain("Error: failed");
    expect(result).toContain(
      "Caused by: PrismaClientKnownRequestError (P2002): [message redacted]",
    );
    expect(result).not.toContain("owner-1");
  });
});

describe("installLogRedaction", () => {
  it("redacts the arguments of every console method", () => {
    const log = vi.fn();
    const target = {
      debug: log,
      dir: log,
      error: log,
      info: log,
      log,
      table: log,
      trace: log,
      warn: log,
    };
    installLogRedaction(target as unknown as Console);

    const methods = Object.values(target);
    methods.forEach((method) => {
      method(`Store ${ID}`, { ID });
    });

    expect(log.mock.calls).toEqual(
      methods.map(() => ["Store [redacted-id]", "[object omitted]"]),
    );
  });
});
