// The community rules page (public, static), approved by Sunil in December 2026. The stores ask every app with member
// content to publish rules like these. The contact address itself comes from content/contact.ts.
export const rules = {
  title: "Community rules",
  metaDescription: "The rules every member of Ajinkyans agrees to.",
  lede: "Ajinkyans is a private archive of Sainik School Satara photographs, kept by alumni for alumni. These rules keep it a place every Ajinkyan is glad to open.",
  sections: [
    {
      title: "Post only school photographs",
      body: "Post photographs from the school, its houses, parades, sports, treks and reunions of its alumni. Post only photographs you took or have the right to share.",
    },
    {
      title: "Respect the people in them",
      body: "Do not post anything offensive, hurtful, sexual or violent, and nothing that mocks or shames anyone. If someone in a photograph asks for it to come down, the admins will take it down.",
    },
    {
      title: "Keep it private",
      body: "Photographs here are for members, and for families you share the family link with. Do not copy them elsewhere without the consent of the people in them. A member who has seen a photograph can keep a copy of it, even after it is removed, so post only what you are happy for other members to have.",
    },
    {
      title: "Tag carefully",
      body: "Tag only school numbers you are sure of. A tag tells that member they are in the photograph. To take a tag off, open the photograph's details and press the cross beside the name. You can remove a tag of yourself, a tag you added, and any tag on a photograph you posted. Admins can remove any tag. If you take your own tag off, nobody else can put it back on that photograph.",
    },
    {
      title: "Report what breaks these rules",
      body: "Every photograph has a Report button. Only the admins see reports, and they never see who sent one. When three different members report a photograph it is held, so only its uploader and the admins can see it until an admin decides.",
    },
    {
      title: "Block if you need to",
      body: "After reporting you can block the member who posted it. You will no longer see their photographs or notices, and they are not told. You can unblock them in Settings.",
    },
    {
      title: "What the admins do",
      body: "The admins can keep or remove a reported photograph, and can remove anything that breaks these rules. A member who keeps breaking them can lose their place in the archive.",
    },
  ],
  contact: "Questions about these rules? Write to",
} as const;
