type Notice = { title: string; body?: string; path?: string };

const headers = { "Cache-Control": "private, no-store" };

const MAX_PUSH_BODY_BYTES = 8192;

async function readJsonWithinLimit(request: Request, limit: number): Promise<unknown> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > limit) return undefined;
  const reader = request.body?.getReader?.();
  if (!reader) {
    const text = await request.text();
    if (new TextEncoder().encode(text).byteLength > limit) return undefined;
    return JSON.parse(text);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return undefined;
    }
    chunks.push(value);
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(combined));
}

export async function verifyPush(
  request: Request,
  readNotice: (payload: unknown) => Promise<Notice | null>,
) {
  try {
    // Installed workers can still send GET until the user applies the PWA update.
    let payload: unknown;
    if (request.method === "GET") {
      payload = Object.fromEntries(new URL(request.url).searchParams);
    } else {
      if (
        request.headers.get("content-type")?.split(";")[0].trim() !== "application/json"
      ) return Response.json({ valid: false }, { headers, status: 400 });
      payload = await readJsonWithinLimit(request, MAX_PUSH_BODY_BYTES);
      if (payload === undefined) return Response.json({ valid: false }, { headers, status: 400 });
    }
    const notice = await readNotice(payload);
    if (notice) return Response.json({ valid: true, ...notice }, { headers });
  } catch {
    // A malformed payload or unavailable source must never expose stale data.
  }
  return Response.json({ valid: false }, { headers });
}
