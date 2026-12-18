// The answer to a sign-out. Photographs are kept in the browser's private cache for a year, so a sign-out also asks the
// browser to empty its cache: whoever uses the device next cannot be shown the last member's pictures from it. Only the
// cache is named. Browsers that do not know the header ignore it, and the session itself is ended on the server.
export function signedOutResponse(requestUrl: string): Response {
  return new Response(null, {
    status: 303,
    headers: {
      Location: new URL("/", requestUrl).toString(),
      "Clear-Site-Data": '"cache"',
      "Cache-Control": "private, no-store",
    },
  });
}
