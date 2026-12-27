// Postgres' own classes for a row it will not have, now or later: bad data, a broken rule, no right to it, a refusal by a trigger.
// Any other code, or none, is the database's trouble or the line's, so trying again may help.
const REFUSED_FOR_GOOD = /^(22|23|42|P0)/;

export const refusedForGood = (code: string | undefined) => REFUSED_FOR_GOOD.test(code ?? "");
