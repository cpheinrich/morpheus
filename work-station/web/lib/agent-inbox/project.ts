import "server-only";
import type { Firestore } from "@google-cloud/firestore";

// Replace this file in the consuming project. Never bundle it in the client.
export interface StationProject {
  project: string;
  origin: string;
  namespace: string;
  owners: readonly string[];
  prefixes: readonly string[];
  guidance: readonly string[];
  verifiedMember(): Promise<string | null>;
  database(): Firestore;
  worklog(task: string): string | undefined;
}

export const project: StationProject = {
  project: "HQ",
  origin: "https://example.invalid",
  namespace: "disabled",
  owners: [],
  prefixes: [],
  guidance: [],
  verifiedMember: async () => null,
  database() { throw Error("Configure the project Firestore adapter"); },
  worklog: () => undefined,
};
