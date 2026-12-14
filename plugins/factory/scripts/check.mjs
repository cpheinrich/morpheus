import { readdir } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
for (const dir of ["src", "scripts", "tests"])
  for (const name of await readdir(new URL(`../${dir}/`, import.meta.url)))
    if (name.endsWith(".mjs"))
      execFileSync(
        process.execPath,
        ["--check", fileURLToPath(new URL(`../${dir}/${name}`, import.meta.url))],
        { stdio: "inherit" },
      );
execFileSync(
  "python3",
  ["-c", 'import ast; ast.parse(open("src/guardian.py").read()); ast.parse(open("src/owned_processes.py").read()); ast.parse(open("src/termination_proof.py").read())'],
  { cwd: new URL("..", import.meta.url), stdio: "inherit" },
);
