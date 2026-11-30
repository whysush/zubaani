// Which of the device's own voices is pleasant enough to read entries aloud.
import { Lang, langInfo } from '../core/lang/langs';

type Voice = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'voiceURI'>;

// eSpeak and its relatives. Firefox on Linux does not say "eSpeak" in the name: there,
// every system voice comes through speech-dispatcher ("speechd"), which uses it.
const ROBOTIC = /e-?speak|speechd|speech-dispatcher|mbrola|festival|flite|pico|svox|robot/i;
// the joke voices of macOS
const JOKE = /^(?:albert|bad news|bahh|bells|boing|bubbles|cellos|deranged|fred|good news|hysterical|jester|junior|kathy|organ|pipe organ|ralph|superstar|trinoids|whisper|wobble|zarvox|eddy|flo|grandma|grandpa|reed|rocko|sandy|shelley)\b/i;
const GOOD = /natural|neural|premium|enhanced|siri|google|online/i;

export function chooseVoice<V extends Voice>(voices: V[], lang: Lang): V | undefined {
  const tag = (v: Voice) => v.lang.replace('_', '-').toLowerCase();
  // a Hindi voice can read Marathi, which uses the same letters
  const want = lang === 'en' ? ['en-in', 'en-gb', 'en-us', 'en'] : lang === 'mr' ? ['mr', 'hi'] : [langInfo(lang).bcp47.toLowerCase(), lang];
  const nice = voices.filter((v) => !ROBOTIC.test(`${v.name} ${v.voiceURI}`) && !JOKE.test(v.name));
  for (const w of want) {
    const fits = nice.filter((v) => tag(v) === w || tag(v).startsWith(`${w}-`));
    if (fits.length) return fits.find((v) => GOOD.test(v.name)) ?? fits[0];
  }
  return undefined;
}
