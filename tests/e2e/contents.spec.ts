import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

/*
 * Tables of contents (IIIF Ranges) on both stages: the NLW register's pages
 * (recipe 0024's shape) and the Women's Archive Wales recording, which comes
 * with chapters of its own (recipe 0026's shape). Saving hands the host the
 * whole table of contents with `structuresSave`.
 */

const AUDIO = "manifests/iiif-pcw-550555/manifest.json";

type Range = { id: string; type: string; label: Record<string, string[]>; items: Range[]; [key: string]: unknown };
type Editor = HTMLElement & { getStructures(): Range[]; setStructures(structures: unknown[]): void };
type ImageEditor = Editor & { getCanvasIndex(): number; getCanvasId(): string | null };

const structures = (page: Page) =>
  page.evaluate(() => (document.querySelector("mango-annotation-editor") as Editor).getStructures());

const canvasIndex = (page: Page) =>
  page.evaluate(() => (document.querySelector("mango-annotation-editor") as ImageEditor).getCanvasIndex());

const canvasId = (page: Page) =>
  page.evaluate(() => (document.querySelector("mango-annotation-editor") as ImageEditor).getCanvasId());

/** Collects the events the editor dispatches. */
const recordEvents = (page: Page) =>
  page.evaluate(() => {
    const events: { type: string; detail: unknown }[] = [];
    (window as unknown as { events: typeof events }).events = events;
    const editor = document.querySelector("mango-annotation-editor")!;
    for (const type of ["structuresSave", "annotationCreate", "annotationUpdate", "annotationDelete"]) {
      editor.addEventListener(type, (event) => events.push({ type, detail: (event as CustomEvent).detail }));
    }
  });

const events = (page: Page) =>
  page.evaluate(() => (window as unknown as { events: { type: string; detail: { structures: Range[] } }[] }).events);

/** The title field, one per authoring language: the demo writes in English. */
const TITLE = "Title (English)";

const contents = (page: Page) => page.getByRole("region", { name: "Contents" });

test.describe("contents of a book", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/annotation-editor.html");
    await expect(page.getByRole("tab", { name: "Contents" })).toBeVisible();
    await recordEvents(page);
    await page.getByRole("tab", { name: "Contents" }).click();
  });

  test("groups pages into nested chapters and saves them as Ranges", async ({ page }) => {
    const panel = contents(page);
    // A new chapter opens for editing, its title one field per language.
    await panel.getByRole("button", { name: "Add chapter" }).click();
    await panel.getByLabel(TITLE).fill("Register");

    // A chapter inside keeps its parent's own page where it is.
    await panel.getByRole("button", { name: "Add a chapter inside" }).click();
    await panel.getByLabel(TITLE).fill("First entries");
    await panel.getByRole("combobox", { name: "To", exact: true }).selectOption({ index: 2 });

    // Two authoring levels by default. The stronger parent row and branch make
    // the relationship visible, and a child cannot gain another child.
    await expect(panel.locator(".toc__row--parent")).toContainText("Register");
    await expect(panel.locator(".toc__tree .toc__tree").getByLabel(TITLE)).toHaveValue("First entries");
    await expect(panel.getByRole("button", { name: "Add a chapter inside" })).toHaveCount(0);

    const [range] = await structures(page);
    expect(range).toMatchObject({
      type: "Range",
      label: { en: ["Register"] },
      items: [{ type: "Canvas" }, { type: "Range", label: { en: ["First entries"] } }],
    });
    const child = range.items[1];
    expect(child.items).toHaveLength(3);
    expect(child.items.every((item) => item.type === "Canvas")).toBe(true);

    await panel.getByRole("button", { name: "Save contents" }).click();
    await expect(panel.getByRole("status")).toHaveText("Contents saved.");
    const [saved] = await events(page);
    expect(saved.type).toBe("structuresSave");
    expect(saved.detail.structures).toEqual([range]);

    // Nothing travels as an annotation, and a later save sends the whole table again.
    await panel.getByRole("button", { name: "Edit Register" }).click();
    await panel.getByLabel(TITLE).fill("Constabulary register");
    await panel.getByRole("button", { name: "Save contents" }).click();
    const sent = await events(page);
    expect(sent.map((event) => event.type)).toEqual(["structuresSave", "structuresSave"]);
    expect(sent[1].detail.structures[0].label).toEqual({ en: ["Constabulary register"] });
  });

  test("allows the configured number of chapter levels", async ({ page }) => {
    await page.evaluate(() => {
      const editor = document.querySelector("mango-annotation-editor") as HTMLElement & { config: string };
      const config = JSON.parse(editor.config);
      config.annotations.contentsLevels = 3;
      editor.config = JSON.stringify(config);
    });

    const panel = contents(page);
    await panel.getByRole("button", { name: "Add chapter" }).click();
    await panel.getByLabel(TITLE).fill("Part");
    await panel.getByRole("button", { name: "Add a chapter inside" }).click();
    await panel.getByLabel(TITLE).fill("Chapter");
    await expect(panel.getByRole("button", { name: "Add a chapter inside" })).toBeEnabled();
    await panel.getByRole("button", { name: "Add a chapter inside" }).click();
    await panel.getByLabel(TITLE).fill("Section");
    await expect(panel.getByRole("button", { name: "Add a chapter inside" })).toHaveCount(0);

    const [part] = await structures(page);
    expect(part.items[1]).toMatchObject({
      type: "Range",
      label: { en: ["Chapter"] },
      items: [{ type: "Canvas" }, { type: "Range", label: { en: ["Section"] } }],
    });
  });

  test("turns pages while an image chapter is being authored", async ({ page }) => {
    const panel = contents(page);
    await panel.getByRole("button", { name: "Add chapter" }).click();
    await panel.getByLabel(TITLE).fill("Illustrations");

    await expect(panel.getByRole("button", { name: "From: Use current page" })).toBeDisabled();
    await page.getByRole("button", { name: "Next canvas" }).click();
    await expect.poll(() => canvasIndex(page)).toBe(1);

    const currentCanvasId = await canvasId(page);
    await panel.getByRole("button", { name: "To: Use current page" }).click();
    expect((await structures(page))[0].items.at(-1)!.id).toBe(currentCanvasId);
    await panel.getByRole("button", { name: "From: Use current page" }).click();
    expect((await structures(page))[0].items.map((item) => item.id)).toEqual([currentCanvasId]);

    await panel.getByRole("combobox", { name: "To", exact: true }).selectOption({ index: 2 });
    await expect.poll(() => canvasIndex(page)).toBe(2);
    await page.getByRole("button", { name: "Previous canvas" }).click();
    await expect.poll(() => canvasIndex(page)).toBe(1);
  });

  test("downloads annotations, contents or both once contents are saved", async ({ page }) => {
    const header = page.locator(".viewer__top-row");
    // Nothing saved yet: one button, as before.
    await expect(header.getByRole("button", { name: "Download annotations (0)" })).toBeDisabled();

    const panel = contents(page);
    await panel.getByRole("button", { name: "Add chapter" }).click();
    await panel.getByLabel(TITLE).fill("Register");
    await panel.getByRole("button", { name: "Save contents" }).click();

    await page.evaluate(() => {
      const detail: Record<string, unknown> = {};
      (window as unknown as { exported: typeof detail }).exported = detail;
      const editor = document.querySelector("mango-annotation-editor")!;
      for (const type of ["exportAnnotationPage", "exportStructures"]) {
        editor.addEventListener(type, (event) => (detail[type] = (event as CustomEvent).detail));
      }
    });
    const exported = () =>
      page.evaluate(() => (window as unknown as { exported: Record<string, Record<string, unknown>> }).exported);

    const choose = async (item: string, file: string) => {
      await page.evaluate(() => {
        const detail = (window as unknown as { exported: Record<string, unknown> }).exported;
        for (const key of Object.keys(detail)) delete detail[key];
      });
      await header.getByRole("button", { name: "Download", exact: true }).click();
      const download = page.waitForEvent("download");
      await header.getByRole("menuitem", { name: item, exact: true }).click();
      const done = await download;
      expect(done.suggestedFilename()).toBe(file);
      return JSON.parse(await readFile((await done.path())!, "utf8"));
    };

    await header.getByRole("button", { name: "Download", exact: true }).click();
    await expect(header.getByRole("menuitem", { name: "Annotations (0)" })).toBeDisabled();
    await header.getByRole("button", { name: "Download", exact: true }).click();

    const contentsFile = await choose("Contents", "contents-draft.json");
    expect(contentsFile).toMatchObject({ structures: [{ type: "Range", label: { en: ["Register"] } }] });
    const onlyContents = await exported();
    expect(Object.keys(onlyContents)).toEqual(["exportStructures"]);
    expect(onlyContents.exportStructures).toMatchObject({
      structures: [{ type: "Range", label: { en: ["Register"] } }],
      publicationValid: false,
    });

    const bothFile = await choose("Annotations and contents", "annotations-and-contents-draft.json");
    expect(bothFile.annotations).toMatchObject({ type: "AnnotationPage", items: [] });
    expect(bothFile.structures).toEqual(contentsFile.structures);
    const both = await exported();
    expect(Object.keys(both).sort()).toEqual(["exportAnnotationPage", "exportStructures"]);
  });

  test("indents a chapter into the one above without making another", async ({ page }) => {
    const panel = contents(page);
    for (const title of ["Part one", "Part two"]) {
      await panel.getByRole("button", { name: "Add chapter" }).click();
      await panel.getByLabel(TITLE).fill(title);
    }
    await panel.getByRole("button", { name: "Move into the chapter above" }).click();

    const [part] = await structures(page);
    expect(await structures(page)).toHaveLength(1);
    expect(part.label).toEqual({ en: ["Part one"] });
    expect(part.items).toMatchObject([{ type: "Canvas" }, { type: "Range", label: { en: ["Part two"] } }]);
    await expect(panel.locator(".toc__problem")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Save contents" })).toBeEnabled();
  });

  test("makes a chapter a heading over the chapters inside it", async ({ page }) => {
    const panel = contents(page);
    await panel.getByRole("button", { name: "Add chapter" }).click();
    await panel.getByLabel(TITLE).fill("Volume one");
    await panel.getByLabel("Heading only, without pages of its own").check();
    // A heading on its own goes nowhere, which a Range may not do.
    await expect(panel.getByText("A heading needs chapters inside it.")).toBeVisible();
    await panel.getByRole("button", { name: "Save contents" }).click();
    await expect(panel.getByText("Fix the chapters marked in red before saving.")).toBeVisible();
    expect(await events(page)).toEqual([]);

    await panel.getByRole("button", { name: "Add a chapter inside" }).click();
    await panel.getByLabel(TITLE).fill("Entries");
    const [heading] = await structures(page);
    expect(heading.items).toMatchObject([{ type: "Range", label: { en: ["Entries"] } }]);
    await panel.getByRole("button", { name: "Save contents" }).click();
    await expect(panel.getByRole("status")).toHaveText("Contents saved.");
  });

  test("will not save a chapter without a title", async ({ page }) => {
    const panel = contents(page);
    await panel.getByRole("button", { name: "Add chapter" }).click();
    // A newly added chapter stays neutral until closed or saved.
    await panel.getByRole("button", { name: "Save contents" }).click();
    await expect(panel.getByText("Give it a title.")).toBeVisible();
    await expect(panel.getByText("Fix the chapters marked in red before saving.")).toBeVisible();
    expect(await events(page)).toEqual([]);
  });

  test("opens the table of contents the host hands it, as saved", async ({ page }) => {
    await page.evaluate(() =>
      (document.querySelector("mango-annotation-editor") as Editor).setStructures([
        {
          id: "https://example.org/range/1",
          type: "Range",
          label: { en: ["From the host"] },
          items: [{ id: "https://example.org/elsewhere", type: "Canvas" }],
        },
      ]),
    );
    const panel = contents(page);
    await expect(panel.getByRole("button", { name: /From the host \(needs fixing\)/ })).toBeVisible();
    await panel.getByRole("button", { name: "Edit From the host" }).click();
    await expect(panel.getByLabel(TITLE)).toHaveValue("From the host");
    // A page the item does not have is flagged, and nothing is unsaved.
    await expect(panel.getByText("It points to a page or recording that is not in this item.")).toBeVisible();
    await expect(panel.getByRole("button", { name: "Save contents" })).toHaveCount(0);
  });
});

test.describe("contents of a recording", () => {
  test.beforeEach(async ({ page }) => {
    const params = new URLSearchParams({ manifest: new URL(AUDIO, "http://127.0.0.1:4173/").href, type: "audio" });
    await page.goto(`/annotation-editor.html?${params}`);
    await expect(page.getByLabel("Start", { exact: true })).toBeVisible();
    await recordEvents(page);
    await page.getByRole("tab", { name: "Contents" }).click();
  });

  const outline = (page: Page) => contents(page).getByRole("navigation", { name: "Chapters" });

  test("opens the recording's own chapters and keeps what it does not edit", async ({ page }) => {
    // The chapters are in the sidebar, so the player shows the transcript directly without a tab bar.
    await expect(page.getByRole("region", { name: "Transcript" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Transcript" })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Chapters" })).toHaveCount(0);

    const before = await structures(page);
    expect(before[0].items).toHaveLength(14);

    await outline(page).getByRole("button", { name: "Edit Learning hosiery production" }).click();
    const title = contents(page).getByLabel(TITLE);
    await expect(title).toHaveValue("Learning hosiery production");
    await title.fill("Learning the trade");

    await contents(page).getByRole("button", { name: "Save contents" }).click();
    const [saved] = await events(page);
    expect(saved.type).toBe("structuresSave");
    const [group] = saved.detail.structures;
    // Same Ranges, same ids, thumbnails kept; only the title changed.
    expect(group.items.map((range) => range.id)).toEqual(before[0].items.map((range) => range.id));
    expect(group.items[1]).toEqual({ ...before[0].items[1], label: { en: ["Learning the trade"] } });
  });

  test("types the player's hotkey letters into fields, rather than into the player", async ({ page }) => {
    await outline(page).getByRole("button", { name: "Edit Background and joining Corgi" }).click();
    const title = contents(page).getByLabel(TITLE);
    await title.fill("");
    // f, k, m and space are RAMP's fullscreen, play and mute keys.
    await title.pressSequentially("Fifty kilometres of film");
    await expect(title).toHaveValue("Fifty kilometres of film");

    await page.getByRole("tab", { name: "Annotate" }).click();
    await page.getByRole("button", { name: "Transcribe" }).click();
    const field = page.getByPlaceholder("Type it exactly as you hear or see it");
    await field.pressSequentially("my father fixed it");
    await expect(field).toHaveValue("my father fixed it");
  });

  test("writes chapters as time fragments, and flags a gap between them", async ({ page }) => {
    const panel = contents(page);
    await outline(page).getByRole("button", { name: "Edit Background and joining Corgi" }).click();
    const end = panel.getByLabel("End", { exact: true });
    await expect(end).toHaveValue("3:10");
    // Times read as clock times; plain seconds are taken too, and shown back as a clock time.
    await end.fill("2:30x");
    await end.blur();
    await expect(panel.getByText("Enter a time such as 1:02:05, 2:05 or 125.")).toBeVisible();
    await end.fill("150");
    await end.blur();
    await expect(end).toHaveValue("2:30");
    await expect(panel.getByText("Enter a time such as 1:02:05, 2:05 or 125.")).toHaveCount(0);
    await expect(panel.getByRole("button", { name: "Edit Learning hosiery production" })).toBeVisible();
    // The next chapter still starts at 190: a gap, shown on that chapter.
    await outline(page).getByRole("button", { name: "Edit Learning hosiery production" }).click();
    await expect(panel.getByText("There is a gap before this chapter: it plays as silence.")).toBeVisible();

    const fragments = (await structures(page))[0].items.slice(0, 2).map((range) => range.items[0].id.replace(/^.*#/, ""));
    expect(fragments).toEqual(["t=0,150", "t=190,422"]);

    // Deleting a chapter takes it out of the table.
    await panel.getByRole("button", { name: "Delete chapter" }).click();
    expect((await structures(page))[0].items).toHaveLength(13);
    await expect(panel.getByLabel(TITLE)).toHaveCount(0);
  });
});
