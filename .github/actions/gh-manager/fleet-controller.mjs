import { writeFile } from "node:fs/promises";
import { configuredFleetPilot, configuredFleetTarget, fleetSubmitOperation, requestManagerTriage } from "../../../dist/gh-manager/fleet-pilot.js";
import { connectFleet, readFleetConfig, submitFleetTask, waitForFleetTask } from "../../../plugins/factory/src/fleet-client.mjs";

async function main(configPath, resultPath) {
  const pilot = configuredFleetPilot(process.env.TARGET, process.env);
  const target = configuredFleetTarget(JSON.parse(process.env.GH_MANAGER_FLEET_REQUEST), pilot);
  if (!target) throw new Error("Manager Fleet request does not match the trusted caller");
  const client = await connectFleet(await readFleetConfig(configPath));
  try {
    const { status, result } = await requestManagerTriage(target, {
      submit: request => submitFleetTask(client, request, fleetSubmitOperation(target)),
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
