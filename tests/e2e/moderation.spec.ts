import { expect, test } from "@playwright/test";

/*
 * Moderation state from the host (schema:creativeWorkStatus), on annotations the
 * editor loads from a further `sources` page beside the recording's manifest.
 * The page is stubbed: one annotation waiting for a moderator, one rejected, one
 * published. The user is an admin, so only the rejected one's status stops them
 * changing it.
 */

const AUDIO = "manifests/iiif-pcw-550555/manifest.json";
// The demo server rewrites the fixture's ids to its own address.
const CANVAS = "http://127.0.0.1:4173/manifests/iiif-pcw-550555/canvas/audio";
const SOURCE = "http://127.0.0.1:4173/host/annotate/annotations";
const ADMIN = "https://example.org/users/admin";

const note = (n: number, text: string, status?: string) => ({
  id: `https://example.org/annotation/moderation-${n}`,
  type: "Annotation",
  motivation: "commenting",
  ...(status ? { "schema:creativeWorkStatus": status } : {}),
  creator: { id: "https://example.org/users/jane", type: "Person", name: "Jane Jones" },
  body: { type: "TextualBody", language: "en", format: "text/plain", value: text },
  target: `${CANVAS}#t=${n * 10},${n * 10 + 5}`,
});

test.describe("moderation state", () => {
  test.beforeEach(async ({ page }) => {
    await page.route(SOURCE, (route) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          type: "AnnotationPage",
          items: [
            note(1, "Waiting for a moderator", "Draft"),
            note(2, "Turned down", "Rejected"),
            note(3, "Already published"),
          ],
        }),
      }),
    );
    const params = new URLSearchParams({
      manifest: new URL(AUDIO, "http://127.0.0.1:4173/").href,
      type: "audio",
      user: ADMIN,
      edit: "all",
      delete: "all",
      sources: SOURCE,
    });
    await page.goto(`/annotation-editor.html?${params}`);
    await expect(page.getByLabel("Start", { exact: true })).toBeVisible();
    await page.getByRole("tab", { name: /^All annotations/ }).click();
  });

  test("tags each card with its state, and makes the rejected one read-only", async ({ page }) => {
    const card = (text: string) => page.locator(".annotation-list__card").filter({ hasText: text });

    const waiting = card("Waiting for a moderator");
    await expect(waiting.locator(".annotation-list__status")).toHaveText("Awaiting moderation");
    await expect(waiting.getByRole("button", { name: "Edit" })).toBeVisible();
    await expect(waiting.getByRole("button", { name: "Delete" })).toBeVisible();

    const rejected = card("Turned down");
    await expect(rejected.locator(".annotation-list__status")).toHaveText("Rejected");
    await expect(rejected.getByRole("button", { name: "Edit" })).toHaveCount(0);
    await expect(rejected.getByRole("button", { name: "Delete" })).toHaveCount(0);
    await expect(rejected.getByRole("button", { name: "Jump" })).toBeVisible();

    const published = card("Already published");
    await expect(published.locator(".annotation-list__status")).toHaveCount(0);
    await expect(published.getByRole("button", { name: "Edit" })).toBeVisible();
  });

  test("shows the editor's own state once the user changes one, and sends no status back", async ({ page }) => {
    const waiting = page.locator(".annotation-list__card").filter({ hasText: "Waiting for a moderator" });
    await waiting.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("button", { name: "Update annotation" }).click();

    const edited = page.locator(".annotation-list__card").filter({ hasText: "Waiting for a moderator" });
    await expect(edited.locator(".annotation-list__status")).toHaveCount(0);

    const changeset = await page.evaluate(() =>
      (
        document.querySelector("mango-annotation-editor") as HTMLElement & {
          getChangeset(): { updated: Record<string, unknown>[] };
        }
      ).getChangeset(),
    );
    expect(changeset.updated).toHaveLength(1);
    expect(changeset.updated[0].id).toBe("https://example.org/annotation/moderation-1");
    expect(changeset.updated[0]).not.toHaveProperty("schema:creativeWorkStatus");
  });
});
