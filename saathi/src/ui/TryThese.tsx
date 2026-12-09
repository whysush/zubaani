// Example sentences, each with a Try button. A small box that scrolls.
import { useAssistantCtx } from '../useAssistant';
import { msg } from '../core/lang/messages';
import { Source } from '../core/types';
import { T, useT } from '../useT';

const EXAMPLES = [
  'Ramesh Varma ke khate mein 200 add karo',
  'Ramesh ji ke khate se 120 hatao',
  'Sharma ji ne dedh sau lauta diye',
  'Ramesh Verma ne aadha udhaar chuka diya',
  'Ramesh Yadav ne pura udhaar chuka diya',
  'Ramesh ke khate mein 50 likho',
  'Naya khata kholo, Mohan Gupta, flat 302, Shanti building',
  'Sharma ji ka kitna baaki hai',
  '607 wale ka khata dikhao',
  'Add 50 for Verma',
  'Ramesh Yadav ko uska hisaab WhatsApp pe bhej do',
  'Pichhli entry cancel karo',
  'Anil ko roz 2 litre doodh dena hai',
  'Pappu ko har somvaar aur guruvaar 2 paani ke can dena hai',
  'Paani ka can kisko dena hai',
  'Aaj doodh kisko dena hai',
  'Anil ki doodh ki delivery ho gayi',
  'Kal subah 9 baje supplier ko call karna',
  'Remind me in 2 hours to call Raju',
  'Water the plants every Monday and Thursday at 7 am',
  'Buy milk, eggs and bread',
  'Aaj kya kaam hai',
];

export function TryThese({ source }: { source: Source }) {
  const a = useAssistantCtx();
  const { lang } = useT();
  // the shop's own language first; Hindi speakers have the list below
  const own = lang === 'hi' || lang === 'en' ? [] : ['ex1', 'ex2', 'ex3'].map((k) => msg(lang, k));
  return (
    <section data-testid="try-these" className="card p-4">
      <h2 className="mb-1 font-semibold"><T k="tryThese" /></h2>
      <ul className="max-h-72 divide-y divide-line overflow-y-auto overscroll-contain pe-1">
        {[...own, ...EXAMPLES].map((e) => (
          <li key={e} className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span className="min-w-0"><span className="text-muted">eg. </span><bdi>{e}</bdi></span>
            <button onClick={() => a.send(e, source)} aria-label={`Try: ${e}`} className="min-h-[32px] shrink-0 rounded-full border border-line px-3 text-xs font-semibold hover:bg-brand-50">Try</button>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-muted"><T k="wisprOk" /></p>
    </section>
  );
}
