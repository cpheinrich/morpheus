import { project } from "./project";
import { z } from "zod";

// Only these stable handles can appear in document paths and owner headers.
const key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
const configuration = z.object({
  namespace: key,
  origin: z.url({ protocol: /^https$/ }).refine(value => new URL(value).origin === value),
  owners: z.array(key).refine(ids =>
    new Set(ids).size === ids.length && !ids.includes("Either")
  ),
  prefixes: z.array(z.string().regex(/^[A-Z]{2,4}$/)),
});
export const station = { ...project, ...configuration.parse(project) };

export async function currentOwner() {
  const owner = await station.verifiedMember();
  return owner && station.owners.includes(owner) ? owner : null;
}
