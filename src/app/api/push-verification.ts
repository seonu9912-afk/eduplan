type Notice = { title: string; body?: string; path?: string };

const headers = { "Cache-Control": "private, no-store" };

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
        request.headers.get("content-type")?.split(";")[0].trim() !== "application/json" ||
        Number(request.headers.get("content-length")) > 8192
      ) return Response.json({ valid: false }, { headers, status: 400 });
      payload = await request.json();
    }
    const notice = await readNotice(payload);
    if (notice) return Response.json({ valid: true, ...notice }, { headers });
  } catch {
    // A malformed payload or unavailable source must never expose stale data.
  }
  return Response.json({ valid: false }, { headers });
}
