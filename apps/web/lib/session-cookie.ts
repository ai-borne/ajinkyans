/**
 * How the cookie that keeps a member signed in is written, by the server and by the page alike. On the live site it travels over https
 * alone. It cannot be kept out of reach of scripts (HttpOnly): the page itself talks to the database with it, and renews it. What keeps
 * other scripts off the page is the content policy (lib/content-policy.ts). `address` is the site's own: it alone says whether there is
 * https, since a computer running the app has none.
 */
export const sessionCookieOptions = (address: string | undefined) => ({ secure: address?.startsWith("https:") ?? false });
