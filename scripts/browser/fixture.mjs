export async function createBrowserFixture(admin) {
  await admin.query(`CREATE SCHEMA browser_fixture;
 CREATE TABLE browser_fixture.customers (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL, email text UNIQUE, created_at timestamptz DEFAULT now());
 COMMENT ON TABLE browser_fixture.customers IS 'People who buy from the store';
 CREATE TABLE browser_fixture.orders (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_id bigint REFERENCES browser_fixture.customers(id), total numeric(12,2), placed_at timestamptz DEFAULT now());
 CREATE TABLE browser_fixture.order_items (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id bigint REFERENCES browser_fixture.orders(id), product_name text, quantity integer NOT NULL DEFAULT 1);
 CREATE TABLE browser_fixture.payments (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, order_id bigint REFERENCES browser_fixture.orders(id), amount numeric(12,2), paid_at timestamptz);
 CREATE TABLE browser_fixture.addresses (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, customer_id bigint REFERENCES browser_fixture.customers(id), street text, city text, country text);
 CREATE ROLE graph_browser LOGIN PASSWORD 'browser-disposable'; GRANT USAGE ON SCHEMA browser_fixture TO graph_browser; GRANT SELECT ON ALL TABLES IN SCHEMA browser_fixture TO graph_browser;`);
}
export async function removeBrowserFixture(admin) {
  await admin.query(
    "DROP SCHEMA IF EXISTS browser_fixture CASCADE; DROP ROLE IF EXISTS graph_browser",
  );
}
