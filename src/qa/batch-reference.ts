/** Match Screen QA's first two UUID groups. Live storage and retries keep the full UUID. */
export function qaBatchReference(uuid: string): string {
  return `QA-${uuid.slice(0, 13).toUpperCase()}`;
}
