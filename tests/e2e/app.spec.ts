import { expect, test } from "@playwright/test";
import { openApp, tab, useFixtures, watchErrors } from "./helpers";
import { readFileSync } from "node:fs";

const news = JSON.parse(
  readFileSync(new URL("../../src/data/news.json", import.meta.url), "utf8"),
) as { items: unknown[] };

test.describe("the directory", () => {
  test.beforeEach(async ({ page }) => useFixtures(page));

  test("loads with no console errors", async ({ page }) => {
    const errors = watchErrors(page);
    await openApp(page);
    await expect(page.getByText("3 companies")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("every tab lists its rows", async ({ page }) => {
    await openApp(page);
    await tab(page, "Jobs");
    await expect(
      page.getByRole("button", { name: /Senior Firmware Engineer/ }),
    ).toBeVisible();
    await tab(page, "People");
    await expect(
      page.getByRole("button", { name: "Nick Smoot" }),
    ).toBeVisible();
    await tab(page, "Community");
    await expect(
      page.getByRole("button", { name: /Spokane Angel Alliance/ }).first(),
    ).toBeVisible();
    await tab(page, "History");
    await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
    /* The rows depend on what was in the news this year, so the tab is
       checked for opening rather than for a particular story — and only
       when there is news at all, since an empty News tab is not shown. */
    if (news.items.length > 0) {
      await tab(page, "News");
      await expect(page.getByRole("heading", { name: "News" })).toBeVisible();
    }
  });

  test("selecting a company opens its detail, Escape closes it", async ({
    page,
  }) => {
    await openApp(page);
    await page.getByRole("button", { name: "Itron" }).first().click();
    const detail = page.getByRole("heading", { name: "Itron", level: 2 });
    await expect(detail).toBeVisible();
    await expect(page.getByText("Liberty Lake, WA")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(detail).toBeHidden();
  });

  test("a pay floor keeps the roles whose range reaches it", async ({
    page,
  }) => {
    await openApp(page);
    await tab(page, "Jobs");
    await page.getByRole("button", { name: "Pay", exact: true }).click();
    await page.getByRole("radio", { name: /\$125k\+/ }).click();
    await expect(
      page.getByRole("button", { name: /\$125k\+/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Senior Firmware Engineer/ }),
    ).toBeVisible();
  });
});

test.describe("loading and failure", () => {
  test("loading shows placeholder rows, never an empty directory", async ({
    page,
  }) => {
    await useFixtures(page, { delay: 1500 });
    await page.goto("/");
    await expect(page.getByLabel("Loading")).toBeVisible();
    await expect(
      page.getByText(/0 roles|No roles|Nothing on the map/),
    ).toHaveCount(0);
    await expect(page.getByText("1 role", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Loading")).toBeHidden();
  });

  test("an unreachable directory says so, rather than looking empty", async ({
    page,
  }) => {
    await useFixtures(page, { fail: "companies" });
    await page.goto("/");
    await expect(page.getByText("Can't reach the directory")).toBeVisible();
  });
});

test.describe("community and people", () => {
  test.beforeEach(async ({ page }) => useFixtures(page));

  test("kind filters narrow the list", async ({ page }) => {
    await openApp(page);
    await tab(page, "Community");
    await page.getByRole("button", { name: /^Type/ }).click();
    await page.getByRole("checkbox", { name: "Coffee shop" }).click();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: /Indaba Coffee \(Broadway\)/ }).first(),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Spokane Angel Alliance/ }),
    ).toHaveCount(0);
  });

  test("an organisation links to the people who run it", async ({ page }) => {
    await openApp(page);
    await tab(page, "Community");
    await page
      .getByRole("button", { name: /Innovation Collective/ })
      .first()
      .click();
    await page
      .getByRole("button", { name: /Nick Smoot/ })
      .last()
      .click();
    await expect(
      page.getByRole("heading", { name: "Nick Smoot", level: 2 }),
    ).toBeVisible();
  });

  test("an unclaimed profile states only what is known", async ({ page }) => {
    await openApp(page);
    await tab(page, "People");
    await page.getByRole("button", { name: "Riley Unclaimed" }).click();
    await expect(page.getByText("Is this you?")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Sign in to claim" }),
    ).toBeVisible();
    for (const invented of ["Between roles", "0 years", "Get in touch"])
      await expect(page.getByText(invented)).toHaveCount(0);
  });

  test("a claimed profile shows its own facts", async ({ page }) => {
    await openApp(page);
    await tab(page, "People");
    await page.getByRole("button", { name: "Avery Tester" }).click();
    await expect(page.getByText("Logan, Spokane, WA")).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Get in touch/ }),
    ).toBeVisible();
  });
});

test.describe("the weekly email", () => {
  test.beforeEach(async ({ page }) => useFixtures(page));

  test("the menu opens the sign-up, and sending it asks you to confirm", async ({
    page,
  }) => {
    let sent: unknown = null;
    await page.route("**/api/subscribe", async (route) => {
      sent = route.request().postDataJSON();
      await route.fulfill({
        contentType: "application/json",
        body: JSON.stringify({
          ok: true,
          message: "Check your inbox to confirm.",
        }),
      });
    });
    await openApp(page);
    await page.getByRole("button", { name: "About this site" }).click();
    await page.getByRole("menuitem", { name: "Get the weekly email" }).click();
    const dialog = page.getByRole("dialog", { name: "Get the weekly email" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel("Email").fill("reader@example.com");
    await dialog.getByRole("button", { name: "Subscribe" }).click();
    await expect(
      dialog.getByText("Check your inbox to confirm."),
    ).toBeVisible();
    /* The honeypot goes too, empty — a person never sees it. */
    expect(sent).toEqual({ email: "reader@example.com", website: "" });
  });

  test("a refused address says why and keeps the form", async ({ page }) => {
    await page.route("**/api/subscribe", (route) =>
      route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({
          ok: false,
          message: "That doesn't look like an email address.",
        }),
      }),
    );
    await openApp(page);
    await page.getByRole("button", { name: "About this site" }).click();
    await page.getByRole("menuitem", { name: "Get the weekly email" }).click();
    const dialog = page.getByRole("dialog", { name: "Get the weekly email" });
    await dialog.getByLabel("Email").fill("reader@example.com");
    await dialog.getByRole("button", { name: "Subscribe" }).click();
    await expect(dialog.getByRole("alert")).toHaveText(
      "That doesn't look like an email address.",
    );
    await expect(dialog.getByLabel("Email")).toBeVisible();
  });
});
