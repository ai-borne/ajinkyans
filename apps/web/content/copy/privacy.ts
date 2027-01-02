import { DEVICE_PHOTO_DAYS, DEVICE_PHOTO_LIMITS, REMOVED_FOR_GOOD_DAYS, REMOVED_PHOTO_DAYS, TAKEN_DOWN_PHOTO_DAYS, UNFINISHED_SIGN_OUT_DAYS, UNSENT_PHOTO_DAYS } from "@ajinkyans/core";
import { settings } from "./settings";

const amount = (count: number) => count.toLocaleString("en-IN");

// The privacy page (public, static). Every app store asks for one. Sunil approved the words in December 2026. It names only what
// the app really does, and the services it really uses. The contact address itself comes from content/contact.ts.
export const privacy = {
  title: "Privacy",
  metaDescription: "What Ajinkyans keeps about you, why, and who can see it.",
  lede: "Ajinkyans is an independent archive run by alumni. It keeps as little about you as it can, never sells it, and shows no advertisements.",
  sections: [
    {
      title: "What we keep",
      body: "Your email address and name from Google or Apple when you sign in. If you choose Hide My Email, Apple gives us a private address in place of your own, and may give no name. The profile you fill in: your school number, the years you joined and passed out, your houses, and, if you choose, your city and profession. The photographs you add, with their date, occasion and house, and the school numbers tagged in them. Your likes, the notices sent to you, any reports you send or members you block, and whether you want tag emails. If another member vouches for you, we keep who it was, with a scrambled form of the internet address they used. When you take your own tag off a photograph, we keep a note so that nobody else can put it back; no other member can see it, and it goes when you tag yourself there again, when the photograph is deleted, or with your account. When an admin lets through or takes down a photograph, removes another member's tag, decides on a report, or becomes an admin, we note who, what and when. We keep that note for one year. If your account is deleted, you are taken out of it. So that nobody can copy the list of members, we count how many pages of photographs and names your account opens in an hour. We keep only the latest hour's count and when it was last unusually high, and both go with your account. To prevent misuse, we also count the tags you remove in an hour, and the tag emails you cause, the tag emails you get and the members you vouch for in a day; we keep only the latest counts, and they go with your account.",
    },
    {
      title: "Who can see it",
      body: "Only members who are signed in can see photographs, names, school numbers and tags. A new member can see them as soon as they have joined, before another member has confirmed that they were at the school. Reports are seen by the admins alone, and never with the name of who sent them. Your blocks are seen by nobody but you. Families see only what the family link shows them.",
    },
    {
      title: "Photographs",
      body: "Location data is stripped from photographs before they are kept, and the archive is not offered to search engines. A photograph can be held for an admin to look at, either by an automatic check when it is added or after reports from members. Cloudflare may keep a copy of a photograph for up to a day after it is viewed, so it opens faster. It is only ever sent to a signed-in member. When you add a photograph we note the time, so that a stolen account cannot flood the archive. We count one day. Older notes are cleared the next time you add a photograph, and all of them when you delete your account.",
    },
    {
      title: settings.devicePhotos.title,
      body: `So that a photograph you have seen opens at once, the app keeps copies on the phone or computer you use: up to ${amount(DEVICE_PHOTO_LIMITS.thumb)} small ones and ${amount(DEVICE_PHOTO_LIMITS.display)} larger ones, for up to ${DEVICE_PHOTO_DAYS} days, and never the original. They are removed when you sign out, when your account is deleted, and when another member signs in on the same device. You can remove them yourself, or switch this off, in Settings. Photographs opened from a family link are kept by the browser for at most an hour.`,
    },
    {
      title: "Photographs you are still adding",
      body: `So that closing the app does not lose photographs you are adding, it keeps them on your phone or computer until they are sent: smaller copies with the location already removed, never the originals, and the details you typed with them. Those left when you close the app are sent the next time you open it, for up to ${UNSENT_PHOTO_DAYS} days. After that they are removed without being sent, when you next open the app. They are also removed as soon as they are sent or you take them out, when you sign out, when your account is deleted, and when another member signs in on the same device.`,
    },
    {
      title: "Copies, and what happens when something is removed",
      body: `So that a mistake or an attack cannot lose the archive, we keep locked copies of the photographs in a separate private place. Members cannot see them. When you remove a photograph, it leaves the archive at once, and its files are deleted ${REMOVED_PHOTO_DAYS} days later. A member who had just been looking at it may still be able to open it for a few minutes. A copy that the app kept on a member's phone or computer goes when the app there learns that the photograph is gone, or after ${DEVICE_PHOTO_DAYS} days at most. If a member saved a photograph for themselves, we cannot take that back. When you delete your account, the files of your photographs are deleted at once. Within ${REMOVED_FOR_GOOD_DAYS} days they have left the copies too. A photograph that an admin takes down is kept for ${TAKEN_DOWN_PHOTO_DAYS} days, where no member can see it, in case the law asks for it, and is then deleted in the same way, unless you delete your account, when it is deleted at once. Once a week we also make an encrypted copy of the archive's records, such as names, email addresses, tags and the words under photographs. When you delete your account, your details have left those copies too within ${REMOVED_FOR_GOOD_DAYS} days.`,
    },
    {
      title: "Emails",
      body: `When someone tags your school number we may email you to say so, with the name of the member who tagged you, unless you have blocked them. You can switch these emails off in Settings, under ${settings.emails.title}. We send no other emails and no marketing.`,
    },
    {
      title: "The services we use",
      body: "Google and Apple, for signing in, whichever you choose. Supabase, for accounts and the database. Cloudflare, to run the site, store photographs, check that sign-ins come from a person, run the automatic photograph check, and count visits. Resend, to send tag emails. Each handles only what its part needs. When something in the app breaks, an error report with no photographs or personal details goes to Sentry, which stores it in the United States, so that we can fix it.",
    },
    {
      title: "Counting visits",
      body: "Cloudflare Web Analytics counts visits so we can see whether the site works well. It notes the address of the page, the page you came from, how quickly it loaded and the kind of browser. It sets no cookie, keeps nothing on your phone or computer, and does not run at a family link's private address.",
    },
    {
      title: "Cookies",
      body: `Cookies keep you signed in. One remembers a family link that has been opened, and one remembers whether you see photographs as a grid or one at a time. If a sign-out could not be finished on all your devices, one remembers that for up to ${UNFINISHED_SIGN_OUT_DAYS} days, so that the app can try again. Your choice of light or dark appearance stays in your own browser, and so does a note that you have posted before, so that the full words about a photograph's location are shown only the first time. There are no tracking or advertising cookies.`,
    },
    {
      title: "Your choices",
      body: `You can change your profile in Settings at any time. To have a photograph you appear in taken down, report it or write to us. To have your account and everything it holds deleted, open Settings, then Account, then "${settings.deleteAccount.open}". If you sign in with Apple, we first ask you to confirm with Apple, so that Apple stops the sign-in too. If you cannot sign in, write to us from the email address you sign in with.`,
    },
  ],
  contact: "Questions about your privacy? Write to",
} as const;
