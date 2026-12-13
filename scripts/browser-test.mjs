import { exerciseBrowserWorkspace } from "./browser/scenario.mjs";
import {
  createBrowserFixture,
  removeBrowserFixture,
} from "./browser/fixture.mjs";
import { chromium } from "playwright";
import pg from "pg";
import { mkdir, writeFile } from "node:fs/promises";
const browserRuntime = {
  Client: pg.Client,
  chromium,
  mkdir,
  writeFile,
  environment: process.env,
  log: console.log,
  reportError: console.error,
};
export async function runBrowserTests(overrides = {}) {
  const { Client, chromium, mkdir, writeFile, environment, log, reportError } =
    { ...browserRuntime, ...overrides };
  const origin = environment.DATABASE_GRAPH_TEST_ORIGIN;
  const databaseUrl = environment.DATABASE_GRAPH_TEST_URL;
  if (
    !origin ||
    !databaseUrl ||
    new URL(databaseUrl).pathname !== "/database_graph_test"
  )
    throw new Error(
      "Browser tests require a disposable database_graph_test database and an app URL.",
    );
  const admin = new Client({ connectionString: databaseUrl });
  const errors = [];
  let page;
  let browser;
  let connected = false;
  try {
    await admin.connect();
    connected = true;
    browser = await chromium.launch({
      headless: true,
      ...(environment.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
        ? { executablePath: environment.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
        : {}),
    });

    await createBrowserFixture(admin);
    page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await exerciseBrowserWorkspace({
      page,
      browser,
      origin,
      mkdir,
      writeFile,
      log,
      errors,
    });
  } catch (error) {
    reportError("Browser application errors:", errors);
    if (page) {
      await page
        .screenshot({ path: "artifacts/failure.png", fullPage: true })
        .catch(() => undefined);
      await page
        .locator("body")
        .innerText()
        .then((body) => writeFile("artifacts/failure.txt", body))
        .catch(() => undefined);
    }
    throw error;
  } finally {
    try {
      await browser?.close();
    } finally {
      try {
        if (connected) await removeBrowserFixture(admin);
      } finally {
        await admin.end();
      }
    }
  }
}

if (import.meta.main) await runBrowserTests();
