import type { Plugin } from "vite";

// Counts the pictures the app's server is asked for, in the preview server itself. The database cannot be asked any more: a
// picture with a signed link is sent without looking it up. Nor can the browser: Safari's engine does not show what a service
// worker fetches.

const ASKED_PATH = "/made-up/pictures-asked";
const PICTURE = /^\/api\/v1\/photos\/([^/]+)\/image\//;

export function pictureCounter(): Plugin {
  const asked: string[] = [];
  return {
    name: "made-up-picture-counter",
    configurePreviewServer(server) {
      server.middlewares.use((request, response, next) => {
        const { pathname } = new URL(request.url ?? "/", "http://local");
        const id = PICTURE.exec(pathname)?.[1];
        if (id) asked.push(id);
        if (pathname !== ASKED_PATH) return next();
        response.setHeader("content-type", "application/json");
        response.end(JSON.stringify(asked));
      });
    },
  };
}

/** The photographs whose pictures the server has been asked for so far, in order. */
export async function picturesAsked(site: string): Promise<string[]> {
  return (await (await fetch(`${site}${ASKED_PATH}`)).json()) as string[];
}
