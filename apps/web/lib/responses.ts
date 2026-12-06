export function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: {
      "X-Robots-Tag": "noindex, noimageindex, noarchive",
      "Cache-Control": "private, no-store",
    },
  });
}
