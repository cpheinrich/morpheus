// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import { it, expect, vi, afterEach } from "vitest";
import { AgentInbox } from "../work-station/web/app/hq/team/agents/AgentInbox.js";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows the authorized roster, supplied policy and only eligible decision controls", async () => {
  const request = (to: string) => ({
    id: to.repeat(10), sender: "beta", kind: "agent", text: "Check this",
    contextId: to, work: { category: "approval", to },
  });
  const page = {
    owner: "alpha", owners: ["alpha", "beta", "gamma"], connected: ["gamma"],
    stationPolicy: { project: "Sample", guidance: ["Read the rules"], examples: [], controls: "Consent only" },
    entries: [], requests: [request("alpha"), request("beta")], total: 2,
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({
    ok: true, json: async () => page,
  }).mockImplementation(() => new Promise(() => {})));
  render(<AgentInbox />);
  fireEvent.click(await screen.findByText("Project rules · Sample"));
  expect(screen.getByText("Read the rules")).toBeDefined();
  expect(screen.getByText("Consent only")).toBeDefined();
  expect(screen.getByText("gamma · Paired")).toBeDefined();
  expect(screen.getByText("Waiting for beta")).toBeDefined();
  expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
});
