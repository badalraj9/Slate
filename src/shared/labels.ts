// Decode only known punctuation sequences. Keep original strings for editing and persistence.
const broken=new Map<string,string>();
const legacy='€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
for(const symbol of '·—–“”‘’…→←↗•×°©®™€£✓'){
  const bytes=new TextEncoder().encode(symbol);
  const sequence=Array.from(bytes,b=>b>=128&&b<160?legacy[b-128]:String.fromCharCode(b)).join('');
  broken.set(sequence,symbol);
}
export function displayLabel(text:string){
  if(/[Ââ]/.test(text))for(const [bad,good] of broken)text=text.replaceAll(bad,good);
  return text;
}