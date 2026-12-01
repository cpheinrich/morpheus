import { writeFile } from "node:fs/promises";
import { fleetSubmission, requestManagerTriage } from "../../../dist/gh-manager/fleet-pilot.js";
import { connectFleet, readFleetConfig, submitFleetTask, waitForFleetTask } from "../../../plugins/factory/src/fleet-client.mjs";

async function main(configPath, resultPath) {
  const target = JSON.parse(process.env.GH_MANAGER_FLEET_REQUEST);
  fleetSubmission(target);
  const client = await connectFleet(await readFleetConfig(configPath));
  try {
    const { status, result } = await requestManagerTriage(target, {
      submit: request => submitFleetTask(client, request),
      wait: scope => waitForFleetTask(client, scope, 720, { retryTransient: true }),
      download: scope => client.call("download", scope),
    });
    console.log(`Manager Fleet triage: ${status}`);
    if (result) await writeFile(resultPath, JSON.stringify(result), { mode: 0o600, flag: "wx" });
  } finally { await client.close(); }
}

await main(...process.argv.slice(2)).catch(() => {
  // Provider errors can include configuration or worker text. Keep diagnostics on the controller.
  console.error("Manager Fleet triage: controller or transport unavailable");
  process.exitCode = 1;
});
