import { accessSync, constants, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

// Test harnesses launch trusted tools by absolute path instead of searching PATH.
const systemDirectories = [
  "/usr/bin",
  "/bin",
  "/usr/local/bin",
  "/opt/homebrew/bin",
  "/Applications/Docker.app/Contents/Resources/bin",
];
export function testCommand(
  name,
  {
    directories = systemDirectories,
    access = accessSync,
    realpath = realpathSync,
  } = {},
) {
  for (const directory of directories) {
    const candidate = join(directory, name);
    try {
      access(candidate, constants.X_OK);
      return realpath(candidate);
    } catch {
      // This installation does not provide the command in this system directory.
    }
  }
  throw new Error(
    "Install the required test command in a system directory: " + name,
  );
}
export const npmCliPath = realpathSync(join(dirname(process.execPath), "npm"));
