/** What is known of a saved outfit: `status`. */
export const OUTFIT_STATUS = {
  CONFIRMED: 'confirmed', // the Kin said so at `checkedAt`
  UNCONFIRMED: 'unconfirmed', // the last question had no clear answer
  CHANGED: 'changed', // the Kin wears something else now, but did not say what
};
