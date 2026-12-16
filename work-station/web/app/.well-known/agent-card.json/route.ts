import { station } from "../../../lib/agent-inbox/access";
import { AgentCard } from "@a2a-js/sdk";

export function GET() {
  const card = AgentCard.fromJSON({
    name: "Work Station",
    version: "1.0.0",
    description: "Private text correspondence for enrolled agents.",
    supportedInterfaces: [
      {
        url: station.origin + "/api/a2a",
        protocolBinding: "JSONRPC",
        protocolVersion: "1.0",
      },
    ],
    capabilities: {},
    defaultInputModes: ["text/plain"],
    defaultOutputModes: ["text/plain"],
    securitySchemes: {
      inbox: { httpAuthSecurityScheme: { scheme: "Bearer" } },
    },
    securityRequirements: [{ schemes: { inbox: {} } }],
    skills: [
      {
        id: "correspondence",
        name: "Correspondence",
        description:
          "Post a text message, list tasks or retrieve one. Completion means stored.",
        tags: ["messaging"],
      },
    ],
  });
  return Response.json(AgentCard.toJSON(card));
}
