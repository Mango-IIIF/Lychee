import { afterEach, describe, expect, it, vi } from "vitest";
import { loadExistingAnnotations } from "./load";

const canvas = "https://example.org/canvas/audio";

const cue = (n: number) => ({
  id: `https://example.org/transcript/${n}`,
  type: "Annotation",
  motivation: "supplementing",
  body: { type: "TextualBody", value: `Cue ${n}`, format: "text/plain" },
  target: `${canvas}#t=${n},${n + 1}`,
});

const manifest = (pages: unknown[]) => ({
  items: [{ id: canvas, type: "Canvas", annotations: pages }],
});

describe("loadExistingAnnotations", () => {
  it("leaves out WebVTT and SRT transcript files", async () => {
    const annotations = await loadExistingAnnotations(
      manifest([
        {
          type: "AnnotationPage",
          items: [
            {
              id: "a",
              type: "Annotation",
              motivation: "supplementing",
              body: {
                id: "https://example.org/t.vtt",
                type: "Text",
                format: "text/vtt",
              },
              target: canvas,
            },
            {
              id: "b",
              type: "Annotation",
              motivation: "supplementing",
              body: { id: "https://example.org/t.srt", type: "Text" },
              target: canvas,
            },
            {
              id: "c",
              type: "Annotation",
              motivation: "commenting",
              body: { type: "TextualBody", value: "Kept" },
              target: canvas,
            },
          ],
        },
      ]),
    );
    expect(annotations.map((a) => a.id)).toEqual(["c"]);
  });

  it("leaves out pages of timed transcript cues", async () => {
    const annotations = await loadExistingAnnotations(
      manifest([
        { type: "AnnotationPage", items: [cue(0), cue(1), cue(2)] },
        {
          type: "AnnotationPage",
          items: [cue(3), { ...cue(4), id: "note", motivation: "commenting" }],
        },
      ]),
    );
    expect(annotations.map((a) => a.id)).toEqual([
      "https://example.org/transcript/3",
      "note",
    ]);
  });
});

describe("loadExistingAnnotations with further sources", () => {
  const note = (id: string, value: string, extra: Record<string, unknown> = {}) => ({
    id,
    type: "Annotation",
    motivation: "commenting",
    body: { type: "TextualBody", value },
    target: canvas,
    ...extra,
  });
  const PUBLIC = "https://example.org/item/1/annotations";
  const EDITOR = "https://example.org/node/1/annotate/annotations";

  /** Serves AnnotationPages by URL; anything else is a 404. */
  const serve = (pages: Record<string, unknown>) =>
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) =>
        url in pages
          ? new Response(JSON.stringify(pages[url]), { status: 200 })
          : new Response("Not found", { status: 404 }),
      ),
    );

  afterEach(() => vi.unstubAllGlobals());

  it("adds the sources' annotations to the manifest's, merged by id, with the source's copy", async () => {
    serve({
      [PUBLIC]: { type: "AnnotationPage", items: [note("published", "Public copy")] },
      [EDITOR]: {
        type: "AnnotationPage",
        items: [
          note("published", "Editor copy"),
          note("waiting", "Mine", { "schema:creativeWorkStatus": "Draft" }),
        ],
      },
    });
    const annotations = await loadExistingAnnotations(
      manifest([{ id: PUBLIC, type: "AnnotationPage" }]),
      undefined,
      [EDITOR],
    );
    expect(annotations.map((a) => a.id).sort()).toEqual(["published", "waiting"]);
    const published = annotations.find((a) => a.id === "published") as unknown as { body: { value: string } };
    expect(published.body.value).toBe("Editor copy");
  });

  it("skips a source that fails to load", async () => {
    serve({ [PUBLIC]: { type: "AnnotationPage", items: [note("published", "Public copy")] } });
    const annotations = await loadExistingAnnotations(
      manifest([{ id: PUBLIC, type: "AnnotationPage" }]),
      undefined,
      ["https://example.org/missing"],
    );
    expect(annotations.map((a) => a.id)).toEqual(["published"]);
  });
});
