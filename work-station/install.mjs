// Run from the consuming repository root, with its existing Next app path.
import { constants, copyFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";

const web = process.argv[2];
if (!web || !statSync(join(web, "app")).isDirectory())
  throw Error("Supply a Next.js app root after running morpheus web init");

function add(source, destination) {
  mkdirSync(dirname(destination), { recursive: true });
  try {
    copyFileSync(join(import.meta.dirname, source), destination, constants.COPYFILE_EXCL);
    console.log("Added", destination);
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    console.log("Skipped", destination);
  }
}
for (const path of readdirSync(join(import.meta.dirname, "web"), { recursive: true })) {
  const source = join("web", path);
  if (statSync(join(import.meta.dirname, source)).isFile()) add(source, join(web, path));
}
add("ops/agents.mjs", "ops/agents.mjs");
