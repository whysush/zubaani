import { useEffect, useRef, useState, FormEvent } from 'react';
import { useAssistantCtx } from '../useAssistant';
import { store, useShop } from '../store';
import { readyMessage } from '../core/work';
import { openWhatsApp } from '../statement';
import { T, useT } from '../useT';
import { msg } from '../core/lang/messages';
import { PaymentMode, Source } from '../core/types';
import { Chip } from '../core/engine';
import { langInfo } from '../core/lang/langs';
import { speechSupported } from '../voice/mic';
import { stopSpeaking } from '../voice/speak';
import { placeText } from '../core/place';
import { formatINR } from '../core/numbers';
import { Field, Icon } from './kit';
import { IntakeForm } from './Intake';
import { mealOf, onWayText } from '../core/tiffin';
import { useHeard } from '../useHeard';

/**
 * The main input: a focused text box that Wispr Flow dictates into.
 * Flow inserts a whole sentence at once (a paste or one big insert), which
 * typing never does — so dictated text is sent automatically after a short pause.
 */
export function FlowInput({ source, compact = false }: { source: Source; compact?: boolean }) {
  const a = useAssistantCtx();
  const shop = useShop();
  const { t } = useT();
  const [text, setText] = useState('');
  const [dictated, setDictated] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number>();
  const prevLen = useRef(0);

  useEffect(() => {
    // on a phone, focusing would open the keyboard over the read-back card
    if (a.focusTick && window.matchMedia('(pointer: fine)').matches) ref.current?.focus();
  }, [a.focusTick]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const submit = (value = text) => {
    window.clearTimeout(timer.current); // never send the same words twice
    const v = value.trim();
    if (!v) return;
    a.send(v, source);
    setText('');
    prevLen.current = 0;
    setDictated(false);
  };

  const onInput = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const native = e.nativeEvent as InputEvent;
    const value = (e.target as HTMLTextAreaElement).value;
    const inserted = value.length - prevLen.current;
    prevLen.current = value.length;
    setText(value);
    // Phone keyboards also insert whole words at once; a dictated sentence has a space in it.
    const looksDictated = value.trim() !== '' && (inserted >= 6 || native.inputType === 'insertFromPaste' || native.inputType === 'insertReplacementText') &&
      (/\s/.test(value.trim()) || native.inputType === 'insertFromPaste');
    setDictated(looksDictated);
    window.clearTimeout(timer.current);
    if (looksDictated && shop.settings.autoSendFlow) {
      timer.current = window.setTimeout(() => submit(value), 900);
    }
  };

  const listening = a.listenWindowUntil > Date.now();
  const yesNo = listening && !!a.reply?.chips?.some((c) => c.kind === 'yes');

  return (
    <form
      onSubmit={(e: FormEvent) => { e.preventDefault(); submit(); }}
      className={`flex items-center gap-2 px-3 ${compact ? 'pb-2' : 'py-3'}`}
    >
      <div className={`min-w-0 flex-1 rounded-2xl border bg-white px-3.5 py-2 transition focus-within:border-brand-600 ${dictated || listening ? 'border-brand-600' : 'border-line'}`}>
        <div className={`text-xs font-medium ${dictated || listening ? 'text-brand-700' : 'text-muted'}`}>
          {dictated && shop.settings.autoSendFlow ? t('sending') : yesNo ? `${t('yes')} / ${t('no')}` : t('sayOrType')}
        </div>
        <textarea
          ref={ref}
          value={text}
          rows={text.length > 32 ? 2 : 1}
          onInput={onInput}
          onChange={() => undefined}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }}
          placeholder={msg('en', 'ex1')}
          className={`block w-full resize-none bg-transparent text-base leading-6 outline-none placeholder:text-muted/60 ${text ? '' : 'overflow-hidden whitespace-nowrap'}`}
          aria-label={t('sayOrType')}
          dir="auto"
        />
      </div>
      {text.trim() && <button type="submit" aria-label={t('go')} className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon name="send" size={24} className="rtl:-scale-x-100" /></button>}
      <MicButton source={source} />
    </form>
  );
}

/** Hold while speaking, and let go. From the keyboard, Enter starts it and Enter ends it. */
export function MicButton({ size = 52, source, pill = false }: { size?: number; source?: Source; pill?: boolean }) {
  const a = useAssistantCtx();
  const { listening, opening, thinking } = a.mic;
  const { t } = useT();
  const supported = speechSupported();
  const downAt = useRef(0); // 0: this press does not control a recording
  const { letGo } = a.mic;
  // The release can happen anywhere: outside the button, in a permission question, or in another window.
  useEffect(() => {
    const up = () => { if (downAt.current) letGo(performance.now() - downAt.current); downAt.current = 0; };
    const events = ['pointerup', 'pointercancel', 'blur'] as const;
    events.forEach((e) => window.addEventListener(e, up));
    return () => events.forEach((e) => window.removeEventListener(e, up));
  }, [letGo]);
  const begin = () => { stopSpeaking(); a.mic.start(); };
  if (a.reply?.form?.at === 'phone') return null; // a phone number is typed: ten digits are too easily misheard
  return (
    <button
      type="button"
      title={t(supported ? 'short' : 'unsupported')}
      aria-label={t(supported ? 'short' : 'unsupported')}
      aria-pressed={listening || opening}
      onPointerDown={(e) => {
        if (e.button > 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        if (a.mic.active()) { downAt.current = 0; a.mic.stop(); return; } // started from the keyboard
        downAt.current = performance.now();
        begin();
      }}
      onKeyDown={(e) => {
        if ((e.key !== 'Enter' && e.key !== ' ') || e.repeat) return;
        e.preventDefault();
        if (a.mic.active()) a.mic.stop(); else { begin(); a.mic.letGo(0); }
      }}
      onContextMenu={(e) => e.preventDefault()}
      data-source={source}
      data-mic={listening ? 'listening' : opening ? 'opening' : thinking ? 'thinking' : 'idle'}
      className={pill
        ? `relative flex h-16 min-w-0 flex-1 select-none items-center justify-center gap-2.5 rounded-full text-[17px] font-medium text-white transition ${supported ? 'bg-ink active:bg-black' : 'bg-muted'}`
        : `relative grid shrink-0 select-none place-items-center rounded-full text-white transition ${supported ? 'bg-ink' : 'bg-muted'}`}
      style={pill ? { touchAction: 'none', WebkitTouchCallout: 'none' } : { width: size, height: size, touchAction: 'none', WebkitTouchCallout: 'none' }}
    >
      {(thinking || opening) && <span className={`absolute -inset-1 animate-spin border-2 border-line border-t-ink ${pill ? 'rounded-full opacity-60' : 'rounded-full'}`} />}
      <Icon name="mic" size={24} />
      {pill && <span>{thinking ? 'Working it out…' : listening ? 'Listening… let go when done' : opening ? 'Keep holding…' : 'Hold to speak'}</span>}
    </button>
  );
}

export const MicIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="relative">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);

/** "Working it out…" while the words are being understood. Listening has its own screen. */
export function LevelMeter() {
  const { thinking } = useAssistantCtx().mic;
  const { t } = useT();
  if (!thinking) return null;
  return <div role="status" className="py-2 text-[17px] text-muted">{t('thinking')}</div>;
}

/** Listening: a small panel above the talk bar, with the words as they are heard. */
export function ListeningScreen() {
  const a = useAssistantCtx();
  const { listening, opening, level, interim } = a.mic;
  const heard = useHeard();
  if ((!listening && !opening) || a.reply?.form) return null; // the new-customer form shows the words in its own box
  const words = interim ? heard(interim) : '';
  const cut = words.lastIndexOf(' ');
  return (
    <div data-testid="listening" className="sheet-in absolute inset-x-0 bottom-full z-30 rounded-t-[28px] bg-white px-6 pb-3 pt-4 shadow-sheet">
      <div className="flex items-center gap-4">
        <button type="button" aria-label="Stop listening" onClick={() => a.mic.stop()} className="relative grid h-14 w-14 shrink-0 place-items-center rounded-full bg-ink text-white">
          <span className="ring absolute inset-0 rounded-full bg-[#BDBDBD]" />
          <span className="ring ring-2 absolute inset-0 rounded-full bg-[#BDBDBD]" />
          <span className="absolute inset-0 rounded-full bg-ink" style={{ transform: `scale(${1 + Math.min(level, 1) * 0.15})` }} />
          <Icon name="mic" size={24} className="relative" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-[13px] text-muted">{opening && !listening ? 'Keep holding…' : 'Listening… let go when done'}</div>
          <div data-testid="interim" className="line-clamp-2 text-[20px] font-medium leading-snug">
            {words ? <>{cut > 0 ? words.slice(0, cut + 1) : ''}<span className="text-[#9A9A9A]">{cut > 0 ? words.slice(cut + 1) : words}</span></> : <span className="text-[#B5B5B5]">Say it in your language…</span>}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The saved toast: a black pill above the dock, with Undo counting down from 10. */
function SavedToast({ left, undo }: { left: number; undo: () => void }) {
  return (
    <div role="status" aria-live="polite" data-testid="saved-toast" className="flex items-center gap-3 rounded-[22px] bg-ink py-2 pe-2 ps-5 text-white">
      <Icon name="tick" size={20} />
      <span className="flex-1 text-[16px]">Saved <span className="text-[#B5B5B5]">· Save ho gaya</span></span>
      <button onClick={undo} className="h-11 shrink-0 rounded-full bg-white px-4 font-bold text-ink">Undo · {left}</button>
    </div>
  );
}

/** True when the reply is only "saved": that is a toast, not a sheet. */
export function isSlim(r: ReturnType<typeof useAssistantCtx>['reply']) {
  return !r || (r.tone === 'ok' && !!r.savedIds?.length && !r.chips?.length);
}

/** The conversation card. In a sheet for questions and read-back; a toast for "saved". */
export function AssistantCard({ source }: { source: Source }) {
  const a = useAssistantCtx();
  const heard = useHeard();
  const r = a.reply;
  const { t } = useT();
  const [now, setNow] = useState(Date.now());
  const ticking = !!a.undo || a.listenWindowUntil > now; // no timer (and no battery) when nothing counts down
  useEffect(() => {
    setNow(Date.now());
    if (!ticking) return;
    const i = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(i);
  }, [ticking, a.listenWindowUntil]);
  const undoLeft = a.undo && a.undo.until > now ? Math.min(10, Math.ceil((a.undo.until - now) / 1000)) : 0;
  if (isSlim(r)) return undoLeft ? <SavedToast left={undoLeft} undo={a.doUndo} /> : null;
  if (!r) return null;

  const tone = r.tone ?? 'ok';
  const yesNo = r.chips?.filter((c) => c.kind === 'yes' || c.kind === 'no') ?? [];
  const others = r.chips?.filter((c) => !c.kind || c.kind === 'neutral') ?? [];
  const people = others.filter((c) => /^[@#]/.test(c.value) && !c.value.startsWith('#wa:'));
  const small = others.filter((c) => !people.includes(c));
  const listenLeft = Math.max(0, a.listenWindowUntil - now);
  const plain = (l: string) => l.replace(/^[✓✗]\s*/, '');
  const context = tone === 'confirm' ? 'Is this right?' : tone === 'error' ? 'Sorry, I missed that' : '';

  const choose = (c: Chip) => {
    if (c.value.startsWith('#wa:meal:')) {
      const shop = store.get(), s = shop.subscriptions.find((x) => x.id === c.value.slice(9)), cu = shop.customers.find((x) => x.id === s?.customerId);
      if (s && cu) openWhatsApp(onWayText(cu.name.split(' ')[0], mealOf(s), shop.settings.lang !== 'en', shop.profile?.name), cu.phone);
      return; // the others may still want telling
    }
    if (c.value.startsWith('#wa:')) {
      const shop = store.get(), j = (shop.jobs ?? []).find((x) => x.id === c.value.slice(4));
      const cu = shop.customers.find((x) => x.id === j?.customerId);
      if (j) openWhatsApp(readyMessage(j, cu, shop.profile), cu?.phone);
      a.dismiss();
      return;
    }
    a.send(c.value, source, undefined, 'tap');
  };

  return (
    <div className="relative">
      {tone !== 'confirm' && (
        <button onClick={a.dismiss} aria-label={t('close')} className="absolute -end-3 -top-1 grid h-11 w-11 place-items-center rounded-full text-muted"><Icon name="close" size={20} /></button>
      )}
      {(r.heard || context) && (
        <div className="pe-10 text-[14px] text-muted">
          {r.heard ? <>{t('heardLabel')}: “<bdi data-testid="heard">{heard(r.heard)}</bdi>”</> : null}
          {r.heard && context ? ' · ' : ''}{context}
        </div>
      )}
      <div role="status" aria-live="polite" className={`mt-1 ${tone === 'confirm' ? '' : 'pe-8'}`}>
        <div className="text-[26px] font-bold leading-tight tracking-[-0.01em]">{r.en}</div>
        {r.text !== r.en && <div lang={langInfo(r.lang).bcp47} dir={langInfo(r.lang).rtl ? 'rtl' : 'ltr'} className="mt-2 text-[15px] leading-snug text-muted">{r.text}</div>}
      </div>
      {r.hint && (tone === 'confirm' || tone === 'ask' || r.form) && <div data-testid="card-hint" className="mt-2 text-[15px] text-muted">{r.hint}</div>}
      {r.form && <IntakeForm key={r.form.at} x={r.form} />}
      {!!r.changes?.length && (
        <dl data-testid="changes" className="mt-4 rounded-[22px] bg-fill px-4">
          {r.changes.map((x, i) => (
            <div key={i} className="flex items-baseline justify-between gap-4 border-b border-[#E9E9E6] py-2.5 last:border-0">
              <dt className="shrink-0 text-[15px] text-muted">{x.label}</dt>
              <dd className="text-end text-[16px] font-bold tabular-nums">{x.from !== undefined && <span className="font-normal text-muted">{x.from}<span aria-label="to" className="px-1.5">→</span></span>}{x.to}</dd>
            </div>
          ))}
        </dl>
      )}
      {people.length > 0 && (
        <div className="mt-4 border-t border-line">
          {people.map((c) => (
            <button key={c.value} onClick={() => choose(c)} className="row">
              <span className="min-w-0 flex-1"><span className="block text-[17px]">{c.label}</span>{c.sub && <span className="block text-[14px] text-muted">{c.sub}</span>}</span>
              <Icon name="chevron" size={20} className="text-muted rtl:-scale-x-100" />
            </button>
          ))}
        </div>
      )}
      {small.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2">
          {small.map((c) => c.value.startsWith('#wa:')
            ? <button key={c.value} onClick={() => choose(c)} className="btn-main btn-big w-full"><Icon name="bubble" size={20} />{c.label}</button>
            : <button key={c.value} onClick={() => choose(c)} className="min-h-[56px] rounded-full bg-fill px-5 text-[17px] tabular-nums active:bg-brand-100">{c.label}</button>)}
        </div>
      )}
      {yesNo.length > 0 && (
        <div className={r.form ? 'sticky -bottom-4 -mx-6 mt-3 grid grid-cols-2 gap-2.5 bg-white px-6 pb-4 pt-3' : 'mt-5 flex flex-col gap-2.5'}>
          {yesNo.map((c) => (
            <button key={c.value} onClick={() => choose(c)} className={`${c.kind === 'yes' ? 'btn-main' : 'btn-soft'} btn-big w-full`}>{c.kind === 'yes' && tone === 'confirm' ? plain(c.label).replace(/^Yes\b/, 'Yes, save') : plain(c.label)}</button>
          ))}
        </div>
      )}
      {listenLeft > 0 && yesNo.length > 0 && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-fill2"><div className="h-full bg-ink" style={{ width: `${(listenLeft / 5000) * 100}%` }} /></div>
      )}
      {r.examples && (
        <div className="mt-4">
          <div className="sec">For example</div>
          <div className="space-y-2">{r.examples.map((e, i) => <div key={e} className="rounded-2xl bg-fill px-4 py-3 text-[15px]">“{msg('en', `ex${i + 1}`)}”{r.lang !== 'en' && <span className="text-muted"> (<bdi>{e}</bdi>)</span>}</div>)}</div>
        </div>
      )}
      {r.tips && (
        <div className="mt-4">
          <div className="sec">Try saying</div>
          <div className="space-y-2">{r.tips.map((e) => <div key={e} className="rounded-2xl bg-fill px-4 py-3 text-[15px]">{e}</div>)}</div>
        </div>
      )}
      {r.showFallback && <QuickForm source={source} />}
      {yesNo.some((c) => c.kind === 'yes') && <div className="mt-4 text-center text-[12px] text-muted">You can also just say “haan”.{r.heard && (a.heardBy === 'browser' || a.heardBy === 'cloud') && <span data-testid="heard-online"> {t('heardOnline')}</span>}</div>}
      {!yesNo.some((c) => c.kind === 'yes') && r.heard && (a.heardBy === 'browser' || a.heardBy === 'cloud') && <div data-testid="heard-online" className="mt-4 text-center text-[12px] text-muted">{t('heardOnline')}</div>}
      {undoLeft > 0 && <div className="mt-4"><SavedToast left={undoLeft} undo={a.doUndo} /></div>}
    </div>
  );
}

/** Typing an entry: amount and reason. It still goes through read-back and confirmation. */
export function EntryForm({ customerId, kind, source, done }: { customerId: string; kind: EntryKindChoice; source: Source; done?: () => void }) {
  const a = useAssistantCtx();
  const { t, lang } = useT();
  const [amount, setAmount] = useState('');
  const [item, setItem] = useState('');
  const [mode, setMode] = useState<PaymentMode | ''>('');
  // what a credit was for: "Doodh 100, Bread 100". The rest of the amount stays "not itemised".
  const [rows, setRows] = useState<{ name: string; amount: string }[]>([]);
  const lines = kind === 'add_credit' ? rows.filter((r) => r.name.trim() && Number(r.amount) > 0).map((r) => ({ name: r.name.trim(), amount: Number(r.amount) })) : [];
  const sum = lines.reduce((x, l) => x + Math.round(l.amount * 100), 0) / 100;
  const total = Number(amount) > 0 ? Number(amount) : sum;
  const over = sum > total;
  const money = (v: string) => v.replace(/[^\d.]/g, '').replace(/^(\d{0,9}(?:\.\d{0,2})?).*$/, '$1');
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!customerId || !(total > 0) || over) return;
        // the chosen customer is passed on as it is, so two people with one name are never mixed up
        a.raw({ kind: 'form', customerId, type: kind, amount: total, item: lines.length ? '' : item.trim(), lines, mode: mode || undefined, source, lang });
        done?.();
      }}
    >
      <Field label={`${t('wAmount')} (₹)`}>{(id) => (
        <input id={id} inputMode="decimal" value={amount} autoComplete="off" className="field text-lg font-semibold"
          onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, '').replace(/^(\d{0,9}(?:\.\d{0,2})?).*$/, '$1'))} />
      )}</Field>
      {!lines.length && (
        <Field label={t('reason')}>{(id) => (
          <input id={id} data-testid="reason" value={item} maxLength={80} dir="auto" autoComplete="off" onChange={(e) => setItem(e.target.value)} className="field" />
        )}</Field>
      )}
      {kind === 'add_credit' && (
        <fieldset data-testid="item-rows" className="space-y-2">
          {rows.length > 0 && <legend className="mb-1 text-sm font-medium text-muted">{t('itemsLabel')}</legend>}
          {rows.map((r, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label={t('itemName')} placeholder={t('itemName')} data-testid="item-name" value={r.name} maxLength={40} dir="auto" autoComplete="off" className="field min-w-0 flex-1"
                onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input aria-label={`${t('itemName')} ₹`} placeholder="₹" data-testid="item-amount" inputMode="decimal" value={r.amount} autoComplete="off" className="field w-24 shrink-0 tabular-nums"
                onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: money(e.target.value) } : x)))} />
              <button type="button" aria-label={t('remove')} onClick={() => setRows(rows.filter((_, j) => j !== i))} className="grid h-11 w-11 shrink-0 place-items-center text-muted"><Icon name="close" size={16} /></button>
            </div>
          ))}
          {lines.length > 0 && !over && total > sum && <div className="text-sm text-muted">{formatINR(Math.round((total - sum) * 100) / 100)} {t('notItemised')}</div>}
          {over && <div role="alert" className="text-sm text-red-700">{t('itemsOver', { sum: formatINR(sum) })}</div>}
          <button type="button" data-testid="add-item" onClick={() => setRows([...rows, { name: '', amount: '' }])} className="btn-line w-full">+ {t('addItem')}</button>
        </fieldset>
      )}
      {kind === 'record_payment' && (
        <div role="radiogroup" aria-label={t('payMode')} className="grid grid-cols-3 gap-1">
          {(['cash', 'upi', 'card'] as const).map((m) => (
            <button type="button" key={m} role="radio" aria-checked={mode === m} data-mode={m} onClick={() => setMode(mode === m ? '' : m)}
              className={`min-h-[48px] rounded-full text-[15px] font-medium ${mode === m ? 'bg-ink text-white' : 'bg-fill2'}`}>{t({ cash: 'mCash', upi: 'mUpi', card: 'mCard' }[m])}</button>
          ))}
        </div>
      )}
      <button disabled={!(total > 0) || over} className="btn-main btn-big w-full">{t('go')}</button>
    </form>
  );
}
export type EntryKindChoice = 'add_credit' | 'record_payment';

export function KindSwitch({ kind, set }: { kind: EntryKindChoice; set: (k: EntryKindChoice) => void }) {
  const { t } = useT();
  return (
    <div className="seg">
      {(['add_credit', 'record_payment'] as const).map((k) => (
        <button type="button" key={k} aria-pressed={kind === k} onClick={() => set(k)} ><T k={k === 'add_credit' ? 'kCredit' : 'kPayment'} /></button>
      ))}
    </div>
  );
}

/** Shown after two failures in a row. */
export function QuickForm({ source }: { source: Source }) {
  const shop = useShop();
  const { t } = useT();
  const [cid, setCid] = useState(shop.customers[0]?.id ?? '');
  const [kind, setKind] = useState<EntryKindChoice>('add_credit');
  return (
    <div className="mt-4 space-y-3 border-t border-line pt-3">
      <div className="text-sm font-semibold">{t('orFill')}</div>
      <select aria-label={t('wName')} value={cid} onChange={(e) => setCid(e.target.value)} className="field">
        {shop.customers.map((x) => <option key={x.id} value={x.id}>{[x.name, placeText(x)].filter(Boolean).join(', ')}</option>)}
      </select>
      <KindSwitch kind={kind} set={setKind} />
      <EntryForm customerId={cid} kind={kind} source={source} />
    </div>
  );
}
