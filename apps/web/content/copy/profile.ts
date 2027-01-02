import { RESERVED_NAME_WORDS } from "@ajinkyans/core";

const keptWords = `${RESERVED_NAME_WORDS.slice(0, -1).join(", ")} or ${RESERVED_NAME_WORDS.at(-1)}`;

export const profile = {
  username: "Username",
  schoolNumber: "School number",
  joining: "Joining year",
  passout: "Pass-out year",
  junior: "Junior house",
  senior: "Senior house",
  hostel: "Savitribai Phule Girls' Hostel",
  city: "City",
  profession: "Profession",
  saving: "Saving…",
  save: "Save profile",
  // The two groups of the form in Settings.
  school: "School",
  now: "Now",
  // Asked when a member leaves the form with a change they have not saved.
  unsaved: {
    title: "Leave without saving?",
    body: "You have changed your profile and not saved it.",
    stay: "Keep editing",
    leave: "Leave without saving",
  },
  check: "Check the form",
  signInAgain: "Sign in again",
  founderSkipped: "Profile saved. Founder promotion did not run.",
  updated: "Profile updated",
  onboardingTitle: "Your school number",
  onboardingLede: "This is how batchmates will recognise you.",
  openOnboardingLede: "Enter your school number and pass-out year. Houses and city can wait on your profile.",
  schoolNumberExample: "The number in your old records, such as 1204.",
  passoutExample: "The year you left, such as 1978.",
  numberLocks: "The school number locks once you save it.",
  addPhotograph: "Add a photograph",
  numberTaken: "That school number already belongs to a profile.",
  nameTaken: "That name, or one that looks the same, is already taken. Add your surname or batch year so batchmates can tell you apart.",
  nameReserved: `Names with the words ${keptWords} are kept for the admins. Please choose another.`,
  meTitle: "Your photographs",
  meEmpty: "Nothing posted yet. Your photographs will show here, newest first, with any still waiting for review marked.",
  locked: (schoolNumber: string) => `School No. ${schoolNumber} is locked.`,
} as const;
