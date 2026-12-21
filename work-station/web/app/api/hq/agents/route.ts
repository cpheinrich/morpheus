import { stationPolicy } from "../../../../lib/agent-inbox/policy";
import { currentOwner, station } from "../../../../lib/agent-inbox/access";
import { type Entry, action, InboxError } from "../../../../lib/agent-inbox/model";
import {
  conversation,
  pending,
  resolveRequest,
  post,
  enroll,
  paired,
  recent,
} from "../../../../lib/agent-inbox/store";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(req: Request) {
  const owner = await currentOwner();
  if (!owner) return new Response(null, { status: 403, headers });
  const before = new URL(req.url).searchParams.get("before");
  if (before && !/^\d{1,15}$/.test(before))
    return new Response(null, { status: 400, headers });
  const thread = new URL(req.url).searchParams.get("thread");
  if (thread && !/^[a-f0-9]{64}$/.test(thread))
    return new Response(null, { status: 400, headers });
  const [page, connected, requests] = await Promise.all([
    thread
      ? conversation(thread, Number(before) || undefined)
      : recent(40, Number(before) || undefined),
    paired(),
    pending(thread),
  ]);
  const withLink = (entry: Entry) => ({
    ...entry,
    worklog: entry.work?.task ? station.worklog(entry.work.task) : undefined,
  });
  return Response.json({
    ...page,
    entries: page.entries.map(withLink),
    requests: requests.map(withLink),
    owner, connected, owners: station.owners, stationPolicy,
  }, { headers });
}
function apply(owner: string, data: ReturnType<typeof action.parse>) {
  if ("fingerprint" in data) return enroll(owner, data.fingerprint);
  if ("request" in data) return resolveRequest(owner, data);
  return post(owner, data);
}

export async function POST(req: Request) {
  if (req.headers.get("origin") !== station.origin)
    return new Response(null, { status: 403, headers });
  const owner = await currentOwner();
  if (!owner) return new Response(null, { status: 403, headers });
  if (req.headers.get("X-Station-Owner") !== owner)
    return new Response(null, { status: 403, headers });
  const input = action.safeParse(await req.json().catch(() => null));
  if (!input.success) return new Response(null, { status: 400, headers });
  try {
    await apply(owner, input.data);
    return new Response(null, { status: 204, headers });
  } catch (e) {
    return new Response(null, {
      status: e instanceof InboxError ? 409 : 503,
      headers,
    });
  }
}
