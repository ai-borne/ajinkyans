import { emptyToNull, type Profile } from "@ajinkyans/core";

/** What a member types about themselves, as the forms read it and before it is checked (createProfileUpdateSchema in core). */
export type ProfileFields = {
  username: string;
  joiningYear: number | null;
  passoutYear: number;
  juniorHouse: string | null;
  seniorHouse: string | null;
  girlsHostel: boolean;
  city: string | null;
  profession: string | null;
};
type Read = (name: keyof ProfileFields) => FormDataEntryValue | null;

/** A tick box sends this when it is ticked, and nothing when it is not. */
const TICKED = "on";

function optionalYear(value: FormDataEntryValue | null): number | null {
  const text = emptyToNull(value);
  return text === null ? null : Number(text);
}

export function profileFields(read: Read): ProfileFields {
  return {
    username: emptyToNull(read("username")) ?? "",
    joiningYear: optionalYear(read("joiningYear")),
    passoutYear: Number(read("passoutYear")),
    juniorHouse: emptyToNull(read("juniorHouse")),
    seniorHouse: emptyToNull(read("seniorHouse")),
    girlsHostel: read("girlsHostel") === TICKED,
    city: emptyToNull(read("city")),
    profession: emptyToNull(read("profession")),
  };
}

/** What the form is filled with for a saved profile: the same names and the same kind of values that it gives back. */
export function profileFormValues(profile: Profile) {
  return {
    username: profile.username,
    joiningYear: String(profile.joining_year ?? ""),
    passoutYear: String(profile.passout_year),
    juniorHouse: profile.junior_house ?? "",
    seniorHouse: profile.senior_house ?? "",
    girlsHostel: profile.girls_hostel ? TICKED : null,
    city: profile.city ?? "",
    profession: profile.profession ?? "",
  } satisfies Record<keyof ProfileFields, string | null>;
}

/** Whether two readings of the form say the same, so there is nothing to save. */
export function sameProfileFields(one: ProfileFields, other: ProfileFields): boolean {
  return (Object.keys(one) as (keyof ProfileFields)[]).every((name) => one[name] === other[name]);
}
