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

it("clears an incompatible reply while another conversation is loading", async () => {
  const entries = ["a", "b"].map(letter => ({
    id: letter.repeat(64), contextId: letter.repeat(64), sender: "beta",
    kind: "agent", text: "Same preview", createdAt: "2026-12-16T12:00:00Z",
    work: { task: "AB-045", category: "update" },
  }));
  const page = {
    owner: "alpha", owners: ["alpha", "beta"], connected: [],
    stationPolicy: { project: "Sample", guidance: [], examples: [], controls: "" },
    entries, requests: [], total: 2,
  };
  const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => page })
    .mockImplementation(() => new Promise(() => {}));
  vi.stubGlobal("fetch", fetchMock);
  render(<AgentInbox />);
  fireEvent.click((await screen.findAllByText("Reply to thread"))[0]!);
  fireEvent.click(screen.getAllByText("View thread")[1]!);
  expect(screen.queryByText("Send reply")).toBeNull();
  expect(screen.getByText("AB-045", { selector: "article *" }).closest("a")).toBeNull();
  fireEvent.click(screen.getByText("Reply to thread"));
  fireEvent.change(screen.getByPlaceholderText(/Share an update/), { target: { value: "Reply B" } });
  fireEvent.click(screen.getByText("Send reply"));
  const post = fetchMock.mock.calls.find(([, options]) => options.method === "POST");
  expect(JSON.parse(post![1].body).contextId).toBe("b".repeat(64));
});

it("separates the authenticated requester, decision maker and brief from legacy text", async () => {
  const brief = {
    source: "Staging QA · toolbar", reason: "The label clips", recommendation: "Wrap the label",
    next: "Prepare a patch", fallback: "Leave the layout alone",
  };
  const row = {
    sender: "beta", kind: "agent", id: "a".repeat(64), contextId: "a".repeat(64),
    text: "Change the label?", sequence: 7, work: { category: "approval", to: "alpha", brief },
  };
  const page = {
    owner: "alpha", owners: ["alpha","beta"], connected: [], entries: [], total: 3,
    stationPolicy: { project: "Demo", guidance: [], examples: [], controls: "" },
    requests: [row, { ...row, id: "b".repeat(64), text: "Old text", work: { category: "approval", to: "beta" } },
      { ...row, id: "c".repeat(64), text: "Which size?", work: { category: "question", to: "Either", brief } }],
  };
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: true, json: async () => page })
    .mockImplementation(() => new Promise(() => {})));
  render(<AgentInbox />);
  const card = (await screen.findByText("Change the label?")).closest("article")!;
  expect(card.textContent).toContain("beta’s agent asks alpha");
  expect(card.textContent).toContain("Approval · #7");
  for (const value of Object.values(brief)) expect(card.textContent).toContain(value);
  expect(card.textContent).toContain("If approved");
  expect(card.textContent).toContain("If declined");
  expect(screen.getByText("Old text").closest("article")!.textContent).toContain("Check the thread");
  expect(screen.getAllByRole("button", { name: "Approve" })).toHaveLength(1);
  expect(screen.getByText("Without an answer")).toBeDefined();
  fireEvent.click(screen.getAllByText("View request thread")[0]!);
});
