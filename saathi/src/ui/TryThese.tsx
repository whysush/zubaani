// Example sentences, each with a Try button. A small box that scrolls.
import { useAssistantCtx } from '../useAssistant';
import { msg } from '../core/lang/messages';
import { Source } from '../core/types';
import { T, useT } from '../useT';

const EXAMPLES = [
  'Aaj kitne tiffin banane hain aur kis kis ke?',
  'Neha kal se 5 din bahar hai, tiffin pause kar do',
  'Priya ko kal lunch nahi chahiye',
  'Rahul ko Monday se monthly lunch do, 100 rupees per meal',
  'Rohit agle hafte se sirf dinner lega, lunch band kar do',
  'Farah ka tiffin kal se chalu kar do',
  'Neha ko aaj 2 extra lunch bhejna hai',
  'Neha ka tiffin deliver ho gaya',
  'Sab ka lunch deliver ho gaya, Amit ko chhod kar',
  'Priya ka dinner nahi pahuncha',
  'Priya ko pyaaz lahsun mat dena',
  'Sunita ko har budhvaar lunch nahi chahiye',
  'Amit ne 1000 diye UPI se',
  'Sunita ka hisaab batao',
  'Is mahine kiske kitne paise baaki hain?',
  'Aaj kitna kamaaya aur kitna pending hai?',
  'Kal sabki chhutti hai',
  'Vikram ka plan renew kar do',
  'How many meals do I need to make tomorrow?',
  'Kal 11 baje menu bhejna yaad dilana',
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
