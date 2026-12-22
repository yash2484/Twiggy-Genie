const ASKS_TO_CANCEL =
  /(?<!\p{L})(cancel\p{L}*|cancle|call (it|that) off|stop (the|my) order|radd|रद्द|कैंसल|कैंसिल)(?!\p{L})/iu;
/** "You did not cancel it" and "cancel nahi kiya" complain that nobody did, and "if not, cancel it" asks. */
const WANTED_IT_CANCELLED =
  /(?<!\p{L})((did not|didn['’]?t|if not) cancel|(cancel\p{L}*|कैंसल|कैंसिल) (nahin?|नहीं) (kiya|kia|hua|ho|किया|हुआ|हो))(?![\p{L}\p{M}])/iu;
/** "Did you cancel it?" and "is my order cancelled?" only ask what happened. */
const ASKS_IF_CANCELLED =
  /(?<!\p{L})((?<!(you|u|i|we|they) )did|was|were|is|are|has|have) (you|u|it|that|this|they|(the|my|that|this)( \p{L}+)? order)( (already|just|really|ever|been|get|got|being))* cancel\p{L}*/giu;
/** "Don't cancel it" and "cancel mat karo" ask for the opposite. */
const ASKS_NOT_TO_CANCEL =
  /(?<!\p{L})((do|did|wo|would|should)n['’]?t|never(?! mind)|not|no need)(( (ever|even|dare|you|to|want|need|wish|ask|asked|told))* cancel| (want|need)( \p{L}+){0,3} cancell?ed)\p{L}*|(mat|मत) (cancel\p{L}*|radd|रद्द|कैंसल|कैंसिल)|(cancel\p{L}*|radd|रद्द|कैंसल|कैंसिल)( (?!ky|क्य)\p{L}+)? (mat|nahi|nahin|मत|नहीं)(?!\p{L})/giu;

/** "Won't you cancel it?" is a request, whatever its first word looks like. */
const ASKS_NICELY =
  /(?<!\p{L})((wo|would)n['’]?t you|why (do|wo)n['’]?t (you|we)|why not)(?!\p{L})/giu;

/** Cancelling cannot be undone, so the model gets the tool only when the user's words ask for it. */
export function asksToCancel(text: string): boolean {
  if (WANTED_IT_CANCELLED.test(text)) return true;
  const rest = [ASKS_NICELY, ASKS_IF_CANCELLED, ASKS_NOT_TO_CANCEL].reduce(
    (left, pattern) => left.replace(pattern, " "),
    text,
  );
  return ASKS_TO_CANCEL.test(rest);
}
