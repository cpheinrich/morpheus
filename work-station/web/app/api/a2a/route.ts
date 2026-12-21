import { ZodError } from "zod";
import { dispatch, InboxError, rpc } from "../../../lib/agent-inbox/model";
import { mailbox } from "../../../lib/agent-inbox/store";

function failure(e: unknown): [number, string] {
  if (e instanceof SyntaxError) return [-32700, "Invalid JSON"];
  if (e instanceof ZodError) return [-32602, "Invalid parameters"];
  if (e instanceof InboxError) return [e.code, e.message];
  return [-32603, "Inbox unavailable"];
}

export async function POST(req: Request) {
  const headers = {
    "Cache-Control": "private, no-store",
    "A2A-Version": "1.0",
  };
  let id: string | number | null = null;
  function error(code: number, message: string) {
    return Response.json(
      { jsonrpc: "2.0", id, error: { code, message } },
      { headers },
    );
  }
  try {
    const box = await mailbox(req.headers.get("authorization"));
    if (!box)
      return new Response(null, {
        status: 401,
        headers: { ...headers, "WWW-Authenticate": "Bearer" },
      });
    const version = req.headers.get("A2A-Version");
    if (version && version !== "1.0")
      return error(-32009, "Unsupported version");
    const raw = await req.text();
    if (raw.length > 3500000) return error(-32600, "Request too large");
    const incoming = rpc.safeParse(JSON.parse(raw));
    if (!incoming.success) return error(-32600, "Invalid request");
    id = incoming.data.id;
    const result = await dispatch(incoming.data, box);
    return Response.json({ jsonrpc: "2.0", id, result }, { headers });
  } catch (e) {
    return error(...failure(e));
  }
}
