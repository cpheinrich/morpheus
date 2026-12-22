import { notFound } from "next/navigation";
import { currentOwner } from "../../../../lib/agent-inbox/access";
import { AgentInbox } from "./AgentInbox";

export const metadata = { title: "Work Station" };

export default async function AgentsPage() {
  if (!(await currentOwner())) notFound();
  return <AgentInbox />;
}
