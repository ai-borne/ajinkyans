import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { DB_ERROR_CODES, hasArchiveAccess } from "@ajinkyans/core";
import { copy } from "@/content/copy";
import { enterPath } from "./member-route.ts";
import { afterCreatePath, archiveAccessAfterCreate, profileCreateFields, profileWriteError } from "./profile-create.ts";

const SCHOOL_NUMBER_EXAMPLE = "The number in your old records, such as 1204.";
const PASSOUT_EXAMPLE = "The year you left, such as 1978.";
const NUMBER_LOCKS = "The school number locks once you save it.";

describe("profile create fields", () => {
  it("submits the Google name and hides the username control when that name is free", () => {
    assert.deepEqual(profileCreateFields({ suggestedName: "Asha Patil", nameTaken: false }), {
      showUsername: false,
      username: "Asha Patil",
    });
  });

  it("shows the username control when Google did not provide a name the profile schema accepts", () => {
    assert.deepEqual(profileCreateFields({ suggestedName: null, nameTaken: false }), {
      showUsername: true,
      username: "",
    });
    assert.deepEqual(profileCreateFields({ suggestedName: "   ", nameTaken: false }), {
      showUsername: true,
      username: "",
    });
    assert.deepEqual(profileCreateFields({ suggestedName: "A!", nameTaken: false }), {
      showUsername: true,
      username: "A!",
    });
  });

  it("shows the username control, still starting from the Google name, when that name is taken", () => {
    assert.deepEqual(profileCreateFields({ suggestedName: "Asha Patil", nameTaken: true }), {
      showUsername: true,
      username: "Asha Patil",
    });
  });
});

describe("after create", () => {
  it("opens upload on the pass-out year when the member can enter, and /enter when they cannot", () => {
    const upload = afterCreatePath({ canEnterArchive: true, passoutYear: 1978 });
    assert.equal(upload, "/me?add=1&batch=1978");
    assert.equal(upload.includes("school"), false);
    assert.equal(afterCreatePath({ canEnterArchive: false, passoutYear: 1978 }), "/enter");
  });

  it("keeps the vouching wall on /enter for a pending member", () => {
    assert.equal(enterPath({ userId: "u", profile: { status: "pending" }, vouchingEnabled: true }), "/waiting");
    assert.equal(enterPath({ userId: "u", profile: { status: "pending" }, vouchingEnabled: false }), "/archive");
    assert.equal(
      archiveAccessAfterCreate({ vouchingEnabled: false, founderPromoted: false }),
      hasArchiveAccess("pending", false),
    );
    assert.equal(archiveAccessAfterCreate({ vouchingEnabled: true, founderPromoted: false }), false);
    assert.equal(archiveAccessAfterCreate({ founderPromoted: false }), false);
    assert.equal(archiveAccessAfterCreate({ vouchingEnabled: true, founderPromoted: true }), true);
  });
});

describe("profile write errors", () => {
  it("maps a unique school number or username to the copy sentences", () => {
    const number = profileWriteError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "profiles_school_number_key"',
    });
    assert.equal(number.message, copy.profile.numberTaken);
    assert.equal(number.nameTaken, false);

    const name = profileWriteError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "profiles_username_lower_key"',
    });
    assert.equal(name.message, copy.profile.nameTaken);
    assert.equal(name.nameTaken, true);
  });

  it("says that a name which only looks different is taken, and that some words are kept for admins, and asks for another name", () => {
    const alike = profileWriteError({ code: DB_ERROR_CODES.duplicate, message: "this username is taken" });
    assert.deepEqual(alike, { message: "That name, or one that looks the same, is already taken. Add your surname or batch year so batchmates can tell you apart.", nameTaken: true });
    const kept = profileWriteError({ code: DB_ERROR_CODES.nameReserved, message: "this username is kept for admins" });
    assert.deepEqual(kept, { message: "Names with the words Ajinkyans, Admin, Founder, Moderator or Support are kept for the admins. Please choose another.", nameTaken: true });
  });

  it("maps every other database error to the check sentence and never returns the raw message", () => {
    const raw = 'new row violates row-level security policy for table "profiles"';
    const failure = profileWriteError({ code: "42501", message: raw });
    assert.equal(failure.message, copy.profile.check);
    assert.equal(failure.nameTaken, false);
    assert.equal(failure.message.includes(raw), false);

    const otherUnique = profileWriteError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "profiles_pkey"',
    });
    assert.equal(otherUnique.message, copy.profile.check);
    assert.equal(otherUnique.message.includes("profiles_pkey"), false);
  });
});

describe("join boundary", () => {
  const root = join(import.meta.dirname, "..");

  it("keeps the examples and the next-step button in copy, and has the form render them", () => {
    assert.equal(copy.profile.schoolNumberExample, SCHOOL_NUMBER_EXAMPLE);
    assert.equal(copy.profile.passoutExample, PASSOUT_EXAMPLE);
    assert.equal(copy.profile.numberLocks, NUMBER_LOCKS);
    assert.equal(copy.profile.addPhotograph, "Add a photograph");
    assert.equal(copy.profile.openOnboardingLede.includes("locks"), false);
    assert.equal(copy.profile.onboardingLede.includes("locks"), false);
    assert.equal(copy.profile.onboardingLede, "This is how batchmates will recognise you.");

    const form = readFileSync(join(root, "components/profile-form.tsx"), "utf8");
    assert.match(form, /copy\.profile\.schoolNumberExample/);
    assert.match(form, /copy\.profile\.passoutExample/);
    assert.match(form, /copy\.profile\.numberLocks/);
    assert.match(form, /copy\.profile\.addPhotograph/);
    // A new member is asked for as little as can be: the rest waits in Settings.
    assert.doesNotMatch(form, /joining|junior|senior|hostel|city|profession/i);
    assert.equal(form.includes(SCHOOL_NUMBER_EXAMPLE), false);
    assert.equal(form.includes(PASSOUT_EXAMPLE), false);
    assert.equal(form.includes("Add a photograph"), false);
    assert.doesNotMatch(form, /copy\.profile\.enter/);

    const onboarding = readFileSync(join(root, "app/(member)/onboarding/page.tsx"), "utf8");
    assert.match(onboarding, /suggestedName=\{viewer\.suggestedName\}/);
    assert.match(onboarding, /vouchingEnabled=\{viewer\.vouchingEnabled\}/);
  });

  it("has the profile hook call the pure functions and the create schema, without a second username rule", () => {
    const hook = readFileSync(join(root, "view-models/use-profile-create.ts"), "utf8");
    assert.match(hook, /profileCreateFields\(/);
    assert.match(hook, /profileWriteError\(/);
    assert.match(hook, /afterCreatePath\(/);
    assert.match(hook, /archiveAccessAfterCreate\(/);
    assert.match(hook, /createProfileInputSchema\(/);
    assert.match(hook, /router\.push\(afterCreatePath\(/);
    assert.match(hook, /passoutYear: parsed\.data\.passoutYear/);
    assert.match(hook, /status: "pending"/);
    assert.match(hook, /role: "alumnus"/);
    assert.match(hook, /\/api\/v1\/auth\/founder/);
    assert.doesNotMatch(hook, /usernameSchema/);
    assert.doesNotMatch(hook, /A-Za-z0-9/);
    assert.doesNotMatch(hook, /error\.message/);
    assert.doesNotMatch(hook, /router\.push\("\/enter"\)/);
    assert.doesNotMatch(hook, /schoolNumber=/);
  });
});
