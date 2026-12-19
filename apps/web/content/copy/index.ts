import { common } from "./common.ts";
import { home } from "./home.ts";
import { meta } from "./meta.ts";
import { nav } from "./nav.ts";
import { login } from "./login.ts";
import { archive } from "./archive.ts";
import { batch } from "./batch.ts";
import { photo } from "./photo.ts";
import { profile } from "./profile.ts";
import { share } from "./share.ts";
import { upload } from "./upload.ts";
import { directory } from "./directory.ts";
import { admin } from "./admin.ts";
import { review } from "./review.ts";
import { notices } from "./notices.ts";
import { waiting } from "./waiting.ts";
import { turnstile } from "./turnstile.ts";
import { glance } from "./glance.ts";
import { errors } from "./errors.ts";
import { theme } from "./theme.ts";
import { settings } from "./settings.ts";
import { dates } from "./dates.ts";

export { DISCLAIMER } from "./common.ts";

// One file per screen. Importing "@/content/copy" still gives the whole set.
export const copy = {
  ...common,
  home,
  meta,
  nav,
  login,
  archive,
  batch,
  photo,
  profile,
  share,
  upload,
  directory,
  admin,
  review,
  notices,
  waiting,
  turnstile,
  glance,
  errors,
  theme,
  settings,
  dates,
} as const;
