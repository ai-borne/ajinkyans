import { common } from "./common.ts";
import { home } from "./home.ts";
import { meta } from "./meta.ts";
import { nav } from "./nav.ts";
import { login } from "./login.ts";
import { archive } from "./archive.ts";
import { batch } from "./batch.ts";
import { photo } from "./photo.ts";
import { post } from "./post.ts";
import { profile } from "./profile.ts";
import { share } from "./share.ts";
import { likes } from "./likes.ts";
import { report } from "./report.ts";
import { block } from "./block.ts";
import { rules } from "./rules.ts";
import { privacy } from "./privacy.ts";
import { footer } from "./footer.ts";
import { upload } from "./upload.ts";
import { directory } from "./directory.ts";
import { review } from "./review.ts";
import { notices } from "./notices.ts";
import { waiting } from "./waiting.ts";
import { turnstile } from "./turnstile.ts";
import { retired } from "./retired.ts";
import { shared } from "./shared.ts";
import { errors } from "./errors.ts";
import { theme } from "./theme.ts";
import { settings } from "./settings.ts";
import { dates } from "./dates.ts";
import { leaving, status, unfinishedSignOut } from "./status.ts";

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
  post,
  profile,
  share,
  likes,
  report,
  block,
  rules,
  privacy,
  footer,
  upload,
  directory,
  review,
  notices,
  waiting,
  turnstile,
  retired,
  shared,
  errors,
  theme,
  settings,
  dates,
  status,
  leaving,
  unfinishedSignOut,
} as const;
