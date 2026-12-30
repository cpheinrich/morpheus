import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Firestore } from "@google-cloud/firestore";
declare function connect(projectId: string): Promise<Firestore>;
export declare function registerGuidance(server: McpServer, cwd: string, open?: typeof connect): boolean;
export {};
