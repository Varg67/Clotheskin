/** `lower` of an outfit whose `upper` is one piece for both, like a dress. */
export const ONE_PIECE = 'one piece';

/** How the last question about the outfit went: `lastQuestion` in outfit.json, by Kin. It says nothing about the outfit. */
export const LAST_QUESTION = {
  READ: 'read', // it was answered in a form that can be read, whatever the answer says
  UNREADABLE: 'unreadable', // it was answered, but not in that form
  FAILED: 'failed', // it did not get through
};
