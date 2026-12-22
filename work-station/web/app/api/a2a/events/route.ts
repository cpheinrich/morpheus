import { currentOwner } from "../../../../lib/agent-inbox/access";
import { download, mailbox, waitForChange } from "../../../../lib/agent-inbox/store";
export const maxDuration = 30;
export async function GET(req: Request) {
  const allowed = req.headers.has("authorization")
    ? await mailbox(req.headers.get("authorization"))
    : await currentOwner();
  const headers = { "Cache-Control": "private, no-store" };
  if (!allowed) return new Response(null, { status: 403, headers });
  const params = new URL(req.url).searchParams;
  const file = params.get("file");
  if (file && /^[a-f0-9]{64}$/.test(file)) {
    const result = await download(file);
    if (!result) return new Response(null, { status: 404, headers });
    return new Response(new Uint8Array(result.bytes), {
      headers: {
        ...headers,
        "Content-Type": "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition":
          'attachment; filename="' + result.attachment.name + '"',
        "Content-Security-Policy": "sandbox",
      },
    });
  }
  const after = params.get("after");
  if (!after || !/^\d{1,15}$/.test(after))
    return new Response(null, { status: 400, headers });
  return Response.json(
    { changed: await waitForChange(Number(after), req.signal) },
    { headers },
  );
}
