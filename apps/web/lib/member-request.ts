import { GLANCE_COOKIE, readCookie } from "./glance-cookie";
import { memberRouteAllows } from "./member-route";

export function memberRequestAllows(request: Request, userId: string | null): boolean {
  return memberRouteAllows({
    userId,
    glanceCookie: readCookie(request.headers.get("cookie"), GLANCE_COOKIE),
  });
}
