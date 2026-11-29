import { describe, expect, it } from "vitest";
import type { Annotation } from "@mango-iiif/annotation";
import { moderationStatusOf, withoutModerationStatus } from "./status";

const annotation = (extra: Record<string, unknown> = {}) =>
  ({
    id: "https://example.org/annotation/1",
    type: "Annotation",
    motivation: "commenting",
    body: { type: "TextualBody", value: "A note" },
    target: "https://example.org/canvas/1",
    ...extra,
  }) as unknown as Annotation;

describe("moderationStatusOf", () => {
  it("reads the compact schema: name", () => {
    expect(moderationStatusOf(annotation({ "schema:creativeWorkStatus": "Draft" }))).toBe("draft");
    expect(moderationStatusOf(annotation({ "schema:creativeWorkStatus": "Rejected" }))).toBe("rejected");
  });

  it("reads the full IRIs, over http and https", () => {
    expect(moderationStatusOf(annotation({ "http://schema.org/creativeWorkStatus": "Draft" }))).toBe("draft");
    expect(moderationStatusOf(annotation({ "https://schema.org/creativeWorkStatus": "rejected" }))).toBe("rejected");
  });

  it("reads the first value of a list", () => {
    expect(moderationStatusOf(annotation({ "schema:creativeWorkStatus": ["Draft"] }))).toBe("draft");
  });

  it("is null when published (no status) or for a status it does not know", () => {
    expect(moderationStatusOf(annotation())).toBeNull();
    expect(moderationStatusOf(annotation({ "schema:creativeWorkStatus": "Published" }))).toBeNull();
    expect(moderationStatusOf(annotation({ "schema:creativeWorkStatus": 3 }))).toBeNull();
  });
});

describe("withoutModerationStatus", () => {
  it("drops every spelling and keeps the rest", () => {
    const stripped = withoutModerationStatus({
      id: "a",
      "schema:creativeWorkStatus": "Draft",
      "https://schema.org/creativeWorkStatus": "Draft",
      created: "2026-11-28T16:00:37Z",
    });
    expect(stripped).toEqual({ id: "a", created: "2026-11-28T16:00:37Z" });
  });
});
