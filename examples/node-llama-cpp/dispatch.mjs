// The demo's grammar permits both colors and shelves in either order.
// It constrains shape only. The answer still has to match both cards.
export const task =
  'Copy the two rules. Preserve the time, colors and shelf assignments exactly.';

export const grammar = [
  'root ::= "Before " clock " use " color ". At or after " clock " use " color ". Amber goes to shelf " [AB] ". Violet goes to shelf " [AB] "."',
  'clock ::= ([01] [0-9] | "2" [0-3]) ":" [0-5] [0-9]',
  'color ::= "Amber" | "Violet"',
].join('\n');

const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const rule =
  /^(Before (\d\d:\d\d) use (Amber|Violet)\. At or after \2 use (Amber|Violet)\.) (Amber goes to shelf ([AB])\. Violet goes to shelf ([AB])\.)$/;

// This format is deliberately narrow. The trusted desk fixture keeps one
// rule on line two of each card, with a bilingual note on the routing card.
export function checkRules(output, cards) {
  const match = rule.exec(output);
  if (!match || cards.length !== 2) return null;
  const [, shift, cutoff, early, late, route, Amber, Violet] = match;
  if (
    !time.test(cutoff) ||
    early === late ||
    Amber === Violet ||
    cards[0].split('\n')[1] !== shift ||
    cards[1].split('\n')[1] !== route + ' 晚班交接。'
  )
    return null;
  const shelf = { Amber, Violet };
  return (when) => {
    if (!time.test(when))
      throw new RangeError('Expected a 24-hour HH:MM time.');
    return shelf[when < cutoff ? early : late];
  };
}
