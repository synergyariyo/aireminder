/* Light auto-correct for typed and spoken text. Small, fast and safe. */

const TYPOS: Record<string, string> = {
  teh: 'the',
  adn: 'and',
  nad: 'and',
  taht: 'that',
  thier: 'their',
  recieve: 'receive',
  recieved: 'received',
  seperate: 'separate',
  definately: 'definitely',
  alot: 'a lot',
  becuase: 'because',
  becasue: 'because',
  wich: 'which',
  whit: 'with',
  wiht: 'with',
  yuor: 'your',
  youer: 'your',
  im: "I'm",
  ive: "I've",
  dont: "don't",
  cant: "can't",
  wont: "won't",
  doesnt: "doesn't",
  didnt: "didn't",
  isnt: "isn't",
  arent: "aren't",
  wasnt: "wasn't",
  werent: "weren't",
  hasnt: "hasn't",
  havent: "haven't",
  couldnt: "couldn't",
  shouldnt: "shouldn't",
  wouldnt: "wouldn't",
  thats: "that's",
  whats: "what's",
  lets: "let's",
  gonna: 'going to',
  wanna: 'want to',
  gotta: 'got to',
  ok: 'okay',
  pls: 'please',
  plz: 'please',
  thx: 'thanks',
  tmrw: 'tomorrow',
  tomorow: 'tomorrow',
  tommorow: 'tomorrow',
};

/**
 * Fix common spelling mistakes, missing apostrophes, a lone "i" and the start of sentences.
 * It only touches words it knows, so names and slang stay as the user wrote them.
 */
export function autoCorrectText(input: string): string {
  let text = String(input || '');
  if (!text.trim()) return text;
  // Fix known words, keeping the first letter case when it was a capital.
  text = text.replace(/\b([A-Za-z']+)\b/g, (word) => {
    const lower = word.toLowerCase();
    const fix = TYPOS[lower];
    if (!fix) return word;
    if (word[0] === word[0].toUpperCase() && word[0] !== word[0].toLowerCase()) {
      return fix[0].toUpperCase() + fix.slice(1);
    }
    return fix;
  });
  // A lone "i" is always "I".
  text = text.replace(/\bi\b/g, 'I');
  // One space after a comma or a full stop, and no double spaces.
  text = text.replace(/\s{2,}/g, ' ').replace(/([,.;:!?])(?=[A-Za-z])/g, '$1 ');
  // Start each sentence with a capital letter.
  text = text.replace(/(^|[.!?]\s+)([a-z])/g, (_m, pre, ch) => pre + ch.toUpperCase());
  return text;
}
