import { chromium } from "playwright";
import pg from "pg";
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
export function waitForCanvasStability() {
  return new Promise((resolve) => {
    let previous = "";
    let stableFrames = 0;
    function check() {
      const current =
        document
          .querySelector(".react-flow__viewport")
          ?.getAttribute("style") ?? "";
      stableFrames = current === previous ? stableFrames + 1 : 0;
      previous = current;
      if (stableFrames >= 12) resolve(null);
      else requestAnimationFrame(check);
    }
    requestAnimationFrame(check);
  });
}
export function isDarkTheme() {
  return document.documentElement.dataset.bsTheme === "dark";
}
export function hasNeighborhoodNodes() {
  return document.querySelectorAll(".react-flow__node").length === 3;
}
export function elementTransform(element) {
  return element.style.transform;
}
export function foregroundColor(element) {
  return getComputedStyle(element).color;
}
export function backgroundColor(element) {
  return getComputedStyle(element).backgroundColor;
}
export function hasHorizontalOverflow() {
  return document.documentElement.scrollWidth > window.innerWidth;
}
export function setTextScale(scale) {
  document.documentElement.style.fontSize = scale;
}
export function hasStoredTestPassword() {
  return Object.values(localStorage).join(" ").includes("browser-disposable");
}
export function sessionStorageSize() {
  return sessionStorage.length;
}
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
  await admin.connect();
  const browser = await chromium.launch({
    headless: true,
    ...(environment.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { executablePath: environment.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH }
      : {}),
  });
  const errors = [];
  let page;
  async function selectTestDatabase() {
    await page.getByRole("main", { name: "Databases", exact: true }).waitFor();
    await page
      .getByRole("link", { name: "database_graph_test", exact: true })
      .click();
    await page.getByRole("toolbar", { name: "Database actions" }).waitFor();
  }
  async function settleCanvas() {
    await page.evaluate(waitForCanvasStability);
  }
  async function siteChoice(section, value) {
    await page.getByRole("button", { name: "Layout", exact: true }).click();
    await page.getByRole("menuitem", { name: section, exact: true }).click();
    await page.getByRole("menuitemradio", { name: value, exact: true }).click();
  }
  async function layoutChoice(value) {
    await page.getByRole("button", { name: "Layout", exact: true }).click();
    await page.getByRole("menuitem", { name: "Canvas", exact: true }).click();
    await page
      .getByRole("menuitemcheckbox", { name: value, exact: true })
      .click();
  }
  async function graphAction(value) {
    await page.getByRole("button", { name: "Layout", exact: true }).click();
    await page.getByRole("menuitem", { name: "Graph", exact: true }).click();
    await page.getByRole("button", { name: value, exact: true }).click();
  }
  try {
    await admin.query(`CREATE SCHEMA browser_fixture;
 CREATE TABLE browser_fixture.customers (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, email text UNIQUE, created_at timestamptz DEFAULT now());
 COMMENT ON TABLE browser_fixture.customers IS 'People who buy from the store';
 CREATE TABLE browser_fixture.orders (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_id bigint REFERENCES browser_fixture.customers(id), total numeric(12,2), placed_at timestamptz DEFAULT now());
 CREATE TABLE browser_fixture.order_items (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id bigint REFERENCES browser_fixture.orders(id), product_name text, quantity integer NOT NULL DEFAULT 1);
 CREATE TABLE browser_fixture.payments (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id bigint REFERENCES browser_fixture.orders(id), amount numeric(12,2), paid_at timestamptz);
 CREATE TABLE browser_fixture.addresses (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_id bigint REFERENCES browser_fixture.customers(id), street text, city text, country text);
 CREATE ROLE graph_browser LOGIN PASSWORD 'browser-disposable'; GRANT USAGE ON SCHEMA browser_fixture TO graph_browser; GRANT SELECT ON ALL TABLES IN SCHEMA browser_fixture TO graph_browser;`);
    page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    page.setDefaultTimeout(15000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(origin);
    await page.getByRole("heading", { name: "Connect to database" }).waitFor();
    await mkdir("artifacts", { recursive: true });
    await page.screenshot({ path: "artifacts/login.png", fullPage: true });
    await page
      .getByLabel("Database", { exact: true })
      .fill("database_graph_test");
    await page.getByLabel("Username", { exact: true }).fill("graph_browser");
    await page.getByLabel("Password", { exact: true }).fill("bad-password");
    await page.getByRole("button", { name: "Connect & explore" }).click();
    await page.getByRole("alert").waitFor();
    assert.equal(
      await page.getByLabel("Password", { exact: true }).inputValue(),
      "",
    );
    await page
      .getByLabel("Password", { exact: true })
      .fill("browser-disposable");
    await page.getByRole("button", { name: "Connect & explore" }).click();
    await selectTestDatabase();
    const tree = page.getByRole("tree", { name: "Database objects" });
    const tableItem = (name) =>
      tree.locator(`[data-kind="table"][data-table-name="${name}"]`);
    const columnItem = (name) =>
      tree.locator('[data-kind="column"], [data-kind="primaryKey"]').filter({
        has: page.getByText(name, { exact: true }),
      });
    const inspector = page.getByRole("complementary", {
      name: "Properties inspector",
    });
    assert.equal(await page.getByRole("tab").count(), 5);
    await tableItem("customers").click();
    await inspector.getByLabel("Table properties", { exact: true }).waitFor();
    assert.equal(
      await inspector.getByLabel("Name", { exact: true }).inputValue(),
      "customers",
    );
    const canvasHeader = page.locator(
      '.table-card[aria-label="browser_fixture.customers"] .table-heading',
    );
    assert.equal(
      (await canvasHeader.innerText()).trim(),
      "customers",
      "Canvas title contains only the table name",
    );
    assert.equal(await canvasHeader.locator(".column-count").count(), 0);
    assert.ok(
      (
        await canvasHeader.locator(".schema-icon").getAttribute("class")
      ).includes("bi-table"),
    );
    await columnItem("email").click();
    await inspector.getByLabel("Column properties", { exact: true }).waitFor();
    assert.equal(
      await inspector.getByLabel("Name", { exact: true }).inputValue(),
      "email",
    );
    assert.equal(
      await inspector.getByLabel("Data type", { exact: true }).inputValue(),
      "text",
    );
    // Keyboard tree expansion and column selection use one selection authority.
    await tableItem("customers").click();
    await tableItem("customers").press("ArrowLeft");
    assert.equal(
      await tableItem("customers").getAttribute("aria-expanded"),
      "false",
    );
    await tableItem("customers").press("ArrowRight");
    await tableItem("customers").press("ArrowDown");
    await page.keyboard.press("Enter");
    assert.equal(
      await inspector.getByLabel("Name", { exact: true }).inputValue(),
      "id",
    );
    // Table and canvas rows select column properties without changing the active view.
    await tree
      .getByRole("button", { name: "Open customers table tab", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Show schema", exact: true })
      .click();
    await page.getByRole("grid").getByText("email", { exact: true }).click();
    await inspector.getByLabel("Column properties", { exact: true }).waitFor();
    assert.equal(
      await inspector.getByLabel("Name", { exact: true }).inputValue(),
      "email",
    );
    assert.equal(
      await page
        .getByRole("tab", { name: /customers/ })
        .getAttribute("aria-selected"),
      "true",
    );
    await page.screenshot({
      path: "artifacts/table-editor.png",
      fullPage: true,
    });
    await page.getByRole("tab", { name: "Canvas", exact: true }).click();
    await tableItem("orders").click();
    await page
      .getByRole("button", { name: "orders.customer_id", exact: true })
      .click();
    assert.equal(
      await inspector.getByLabel("Name", { exact: true }).inputValue(),
      "customer_id",
    );
    // The shared tab component supplies keyboard navigation and source-panel relationships.
    await page.getByRole("tab", { name: "Canvas", exact: true }).press("End");
    assert.equal(
      await page
        .getByRole("tab", { name: "Tools", exact: true })
        .getAttribute("aria-selected"),
      "true",
    );
    await page
      .getByRole("tab", { name: "Tools", exact: true })
      .press("ArrowLeft");
    const source = page.getByLabel("Schema JSON source", { exact: true });
    await source.waitFor();
    const exported = JSON.parse(await source.inputValue());
    assert.equal(exported.tables.length, 5);
    assert.ok(!(await source.inputValue()).includes("browser-disposable"));
    assert.equal(await source.getAttribute("readonly"), "");
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await siteChoice("Variant", "Dark");
    await page.waitForFunction(isDarkTheme);
    await siteChoice("Theme", "Flatly");
    await page
      .locator('style[data-site-theme="Flatly"]')
      .waitFor({ state: "attached" });
    await siteChoice("Theme", "Sandstone");
    await siteChoice("Variant", "Light");
    await layoutChoice("Show minimap");
    await page.getByRole("tab", { name: "Canvas", exact: true }).click();
    assert.equal(await page.locator(".react-flow__minimap").count(), 0);
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await layoutChoice("Show minimap");
    await page.getByRole("tab", { name: "Canvas", exact: true }).click();
    await tableItem("customers").click();
    await graphAction("Neighborhood");
    await page.waitForFunction(hasNeighborhoodNodes);
    await tree
      .getByRole("treeitem")
      .filter({ has: page.getByText("Tables", { exact: true }) })
      .click();
    await graphAction("Auto layout");
    await graphAction("Fit all");
    await page.getByRole("searchbox").fill("quantity");
    assert.equal(await tree.locator('[data-kind="table"]').count(), 1);
    assert.equal(
      await tree
        .locator('[data-kind="column"], [data-kind="primaryKey"]')
        .count(),
      1,
    );
    await tree
      .getByRole("button", { name: "Collapse order_items", exact: true })
      .click();
    assert.equal(await tree.locator('[data-kind="table"]').count(), 1);
    assert.equal(
      await tree
        .locator('[data-kind="column"], [data-kind="primaryKey"]')
        .count(),
      0,
    );
    await tree
      .getByRole("button", { name: "Expand order_items", exact: true })
      .click();
    assert.equal(
      await tree
        .locator('[data-kind="column"], [data-kind="primaryKey"]')
        .count(),
      1,
    );
    await tableItem("order_items").press("ArrowLeft");
    assert.equal(
      await tree
        .locator('[data-kind="column"], [data-kind="primaryKey"]')
        .count(),
      0,
    );
    await tableItem("order_items").press("ArrowRight");
    assert.equal(
      await tree
        .locator('[data-kind="column"], [data-kind="primaryKey"]')
        .count(),
      1,
    );
    await tree
      .getByRole("button", { name: "Collapse order_items", exact: true })
      .click();
    await page.getByRole("searchbox").fill("quant");
    assert.equal(
      await tree
        .locator('[data-kind="column"], [data-kind="primaryKey"]')
        .count(),
      1,
    );
    await page.getByRole("searchbox").fill("");
    // Dragged positions survive refresh; changing selection does not change column/table identity.
    await tableItem("orders").click();
    const card = page.locator(".react-flow__node").filter({
      has: page.getByText("orders", { exact: true }),
    });
    await settleCanvas();
    const before = await card.evaluate(elementTransform);
    const box = await card.locator(".table-heading").boundingBox();
    assert.ok(box);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(
      box.x + box.width / 2 + 50,
      box.y + box.height / 2 + 40,
      { steps: 8 },
    );
    await page.mouse.up();
    const moved = await card.evaluate(elementTransform);
    assert.notEqual(moved, before);
    await page.getByRole("button", { name: "Refresh", exact: true }).click();
    await page.getByRole("button", { name: "Refresh", exact: true }).waitFor();
    assert.equal(await card.evaluate(elementTransform), moved);
    const downloaded = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export", exact: true }).click();
    await page
      .getByRole("button", { name: "Export JSON", exact: true })
      .click();
    assert.equal(
      (await downloaded).suggestedFilename(),
      "database-schema.json",
    );
    await tableItem("customers").click();
    await columnItem("email").click();
    await Promise.all(
      (await page.locator(".react-flow__controls-button svg").all()).map(
        async (icon) => {
          const bounds = await icon.boundingBox();
          assert.ok(bounds && bounds.width > 0 && bounds.height > 0);
        },
      ),
    );
    await settleCanvas();
    const treeColumn = tree
      .getByRole("treeitem")
      .filter({ has: page.getByText("email", { exact: true }) });
    const canvasColumn = page.getByRole("button", {
      name: "customers.email",
      exact: true,
    });
    await Promise.all(
      [null, ".schema-icon"].map(async (selector) => {
        const treeElement = selector
          ? treeColumn.locator(selector)
          : treeColumn;
        const canvasElement = selector
          ? canvasColumn.locator(selector)
          : canvasColumn;
        assert.equal(
          await treeElement.evaluate(foregroundColor),
          await canvasElement.evaluate(foregroundColor),
          "Tree and canvas use the same foreground color",
        );
      }),
    );
    assert.equal(
      await treeColumn.evaluate(backgroundColor),
      await canvasColumn.evaluate(backgroundColor),
      "Selection backgrounds match",
    );
    await page.screenshot({ path: "artifacts/graph.png", fullPage: true });
    await tree
      .getByRole("button", { name: "Open customers table tab", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Show schema", exact: true })
      .click();
    await page.screenshot({
      path: "artifacts/table-editor.png",
      fullPage: true,
    });
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await siteChoice("Variant", "Dark");
    await page.getByRole("tab", { name: "Canvas", exact: true }).click();
    await page.screenshot({
      path: "artifacts/editor-dark.png",
      fullPage: true,
    });
    await page.getByRole("tab", { name: "Settings", exact: true }).click();
    await siteChoice("Variant", "Light");
    await page.getByRole("tab", { name: "Canvas", exact: true }).click();
    await page.evaluate(setTextScale, "200%");
    assert.equal(await page.evaluate(hasHorizontalOverflow), false);
    const rootBounds = await tree
      .getByRole("treeitem")
      .filter({ has: page.getByText("Tables", { exact: true }) })
      .boundingBox();
    assert.ok(
      rootBounds && rootBounds.height >= 20,
      "Tables tree remains usable at 200% text",
    );
    await inspector
      .getByLabel("Name", { exact: true })
      .scrollIntoViewIfNeeded();
    assert.ok(
      await inspector.getByLabel("Name", { exact: true }).isVisible(),
      "Properties remain accessible at 200% text",
    );
    await page.screenshot({ path: "artifacts/editor-200.png", fullPage: true });
    await page.evaluate(setTextScale, "");
    assert.equal(
      await page.evaluate(hasStoredTestPassword),
      false,
      "Browser storage never includes connection passwords",
    );
    assert.equal(await page.evaluate(sessionStorageSize), 0);
    await page.reload();
    await selectTestDatabase();
    const second = await browser.newContext();
    const anonymous = await second.newPage();
    await anonymous.goto(origin);
    await anonymous
      .getByRole("heading", { name: "Connect to database" })
      .waitFor();
    await second.close();
    await page.getByRole("button", { name: "Disconnect" }).click();
    await page.getByRole("heading", { name: "Connect to database" }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({
      path: "artifacts/login-mobile.png",
      fullPage: true,
    });
    assert.equal(await page.evaluate(hasHorizontalOverflow), false);
    const expectedAuthFailure =
      "Failed to load resource: the server responded with a status of 401 (Unauthorized)";
    assert.equal(
      errors.filter((error) => error === expectedAuthFailure).length,
      1,
      "Only the intentional wrong-password request may return 401",
    );
    assert.deepEqual(
      errors.filter((error) => error !== expectedAuthFailure),
      [],
    );
    await writeFile(
      "artifacts/browser-verification.json",
      JSON.stringify(
        {
          status: "passed",
          checks: [
            "login and password clearing",
            "shared editor chrome",
            "tables/columns tree",
            "keyboard tree navigation",
            "table properties",
            "column properties",
            "canvas row selection",
            "Schema tab row selection",
            "shared keyboard tabs",
            "read-only Source JSON",
            "theme and variant",
            "minimap preference",
            "neighborhood",
            "column search",
            "drag and refresh",
            "JSON export",
            "200% text",
            "session restore",
            "browser isolation",
            "logout",
            "mobile login",
            "matching tree/canvas icons and selection colors",
            "table-name-only canvas headers",
            "no unexpected console errors",
          ],
        },
        null,
        2,
      ),
    );
    log("Browser checks passed.");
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
    await browser.close();
    await admin.query(
      "DROP SCHEMA IF EXISTS browser_fixture CASCADE; DROP ROLE IF EXISTS graph_browser",
    );
    await admin.end();
  }
}

if (import.meta.main) await runBrowserTests();
