import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { test } from "node:test";
import { sessionSchema } from "../../../shared/contracts/http.js";

async function unusedPort(): Promise<number> {
  const probe = createServer();
  probe.listen(0, "127.0.0.1");
  await once(probe, "listening");
  const address = probe.address();
  assert.ok(address && typeof address !== "string");
  const port = address.port;
  await new Promise<void>((resolve, reject) =>
    probe.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  test(
    `server entry point serves requests and exits cleanly on ${signal}`,
    { timeout: 10000 },
    async (context) => {
      const port = await unusedPort();
      const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port) };
      delete env["HOST"];
      delete env["DATABASE_GRAPH_DEFAULT_SERVER"];
      if (signal === "SIGINT") {
        env["HOST"] = "127.0.0.1";
        env["DATABASE_GRAPH_DEFAULT_SERVER"] = "example-db";
        env["DATABASE_GRAPH_SECURE_COOKIES"] = "true";
      }
      const child = spawn(
        process.execPath,
        ["--import", "tsx", "server/main.ts"],
        { env, stdio: ["ignore", "pipe", "pipe"] },
      );
      context.after(() => {
        if (child.exitCode === null) child.kill("SIGKILL");
      });
      let errors = "";
      child.stderr.setEncoding("utf8").on("data", (data: string) => {
        errors += data;
      });
      const output = await Promise.race([
        once(child.stdout, "data").then(([chunk]) => chunk),
        once(child, "exit").then(([code]) => {
          throw new Error(
            "Server exited before listening (" + String(code) + "): " + errors,
          );
        }),
        once(child, "error").then(([error]) => {
          throw error;
        }),
      ]);
      assert.match(String(output), new RegExp("listening on port " + port));
      const health = await fetch(`http://127.0.0.1:${port}/api/health`);
      assert.equal(health.status, 200);
      assert.deepEqual(await health.json(), { status: "ok" });
      const session = sessionSchema.parse(
        await (await fetch(`http://127.0.0.1:${port}/api/session`)).json(),
      );
      assert.equal(session.connection, null);
      assert.equal(
        session.defaultServer,
        signal === "SIGINT" ? "example-db" : "localhost",
      );
      const stopped = once(child, "exit");
      child.kill(signal);
      const [code] = await stopped;
      assert.equal(code, 0, errors);
    },
  );
}

test("entry point uses port 8080 by default without requiring that port to be free", async () => {
  const { execFile } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const env: NodeJS.ProcessEnv = { ...process.env, HOST: "127.0.0.1" };
  delete env["PORT"];
  const script = `
    import assert from "node:assert/strict";
    import { mock } from "node:test";
    import { Server } from "node:net";
    const listen = Server.prototype.listen;
    mock.method(Server.prototype, "listen", function (options, ...args) {
      assert.equal(options.port, 8080);
      return Reflect.apply(listen, this, [{ ...options, port: 0 }, ...args]);
    });
    await import("./server/main.ts");
    process.emit("SIGTERM");
  `;
  const { stdout } = await promisify(execFile)(
    process.execPath,
    ["--import", "tsx", "--input-type=module", "-e", script],
    { env, timeout: 10000 },
  );
  assert.match(stdout, /listening on port 8080/);
});
