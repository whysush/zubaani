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

/** Tap to speak (it stops by itself after a pause), or hold while speaking. */
export function MicButton({ size = 52, source }: { size?: number; source?: Source }) {
  const a = useAssistantCtx();
  const { listening, opening, thinking, level } = a.mic;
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
        if (a.mic.active()) { downAt.current = 0; a.mic.stop(); return; } // a second tap ends it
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
      className={`relative grid shrink-0 select-none place-items-center rounded-full text-white transition ${listening ? 'bg-red-600' : supported ? 'bg-ink' : 'bg-muted'}`}
      style={{ width: size, height: size, touchAction: 'none', WebkitTouchCallout: 'none' }}
    >
      {listening && <span className="absolute inset-0 animate-ping rounded-full bg-red-500 opacity-40" />}
      {listening && (
        <span className="absolute -inset-1 rounded-full border-4 border-red-400" style={{ transform: `scale(${1 + level * 0.35})` }} />
      )}
      {(thinking || opening) && <span className="absolute -inset-1 animate-spin rounded-full border-2 border-line border-t-ink" />}
      <MicIcon />
    </button>
  );
}

export const MicIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="relative">
    <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
    <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
  </svg>
);

export function LevelMeter() {
  const { listening, thinking, level, metered, interim } = useAssistantCtx().mic;
  const heard = useHeard();
  const { t } = useT();
  if (thinking) return <div role="status" className="card mx-3 mt-3 p-3 text-sm text-muted">{t('thinking')}</div>;
  if (!listening) return null;
  return (
    <div className="mx-3 mt-3 rounded-2xl bg-red-50 p-3 text-sm text-red-800">
      <div className="mb-1 flex items-center gap-2 font-semibold"><span className="h-2 w-2 animate-pulse rounded-full bg-red-600" /> {t('listening')}</div>
      {metered && <div className="h-2 overflow-hidden rounded bg-red-100"><div className="h-full bg-red-500 transition-all" style={{ width: `${Math.round(level * 100)}%` }} /></div>}
      {interim && <div data-testid="interim" className="mt-1 text-stone-700">{heard(interim)}</div>}
    </div>
  );
}

/** The big read-back card. */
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
  // a plain "Done." is just one slim line with Undo, and goes away by itself
  const slim = !!r && r.tone === 'ok' && !!r.savedIds?.length && !r.chips?.length;
  if (slim && !(a.undo && a.undo.until > now)) return null;
  if (slim) {
    return (
      <div className="mx-3 mt-3 flex items-center justify-between rounded-xl bg-ink py-1 pe-1 ps-4 text-white">
        <span role="status" aria-live="polite">✓ {t('saved')}</span>
        <button onClick={a.doUndo} className="btn px-3">{t('undoBtn')} ({Math.min(10, Math.ceil((a.undo!.until - now) / 1000))})</button>
      </div>
    );
  }
  if (!r && !a.undo) return null;

  const tone = r?.tone ?? 'ok';
  const edge = { ask: 'bg-ink', confirm: 'bg-brand-600', ok: 'bg-brand-600', error: 'bg-red-600', info: 'bg-line' }[tone];
  const yesNo = r?.chips?.filter((c) => c.kind === 'yes' || c.kind === 'no') ?? [];
  const others = r?.chips?.filter((c) => !c.kind || c.kind === 'neutral') ?? [];
  const listenLeft = Math.max(0, a.listenWindowUntil - now);

  const choose = (c: Chip) => {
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
    <div className="card relative mx-3 mt-3 overflow-hidden p-4 ps-5">
      <span className={`absolute inset-y-0 start-0 w-1 ${edge}`} />
      {r && tone !== 'confirm' && (
        <button onClick={a.dismiss} aria-label={t('close')} className="absolute end-1 top-1 grid h-11 w-11 place-items-center rounded-full text-muted"><Icon name="close" size={18} /></button>
      )}
      {r && (
        <>
          {r.heard && <div className="mb-1 break-words pe-9 text-sm text-muted">{t('heardLabel')}: “<bdi data-testid="heard">{heard(r.heard)}</bdi>”</div>}
          {r.heard && (a.heardBy === 'browser' || a.heardBy === 'cloud') && <div data-testid="heard-online" className="mb-1 pe-9 text-xs text-muted">⚠ {t('heardOnline')}</div>}
          <div role="status" aria-live="polite" className={tone === 'confirm' ? '' : 'pe-9'}>
            <div className="text-xl font-semibold leading-snug">{r.en}</div>
            {r.text !== r.en && <div lang={langInfo(r.lang).bcp47} dir={langInfo(r.lang).rtl ? 'rtl' : 'ltr'} className="mt-1 text-base leading-snug text-muted">({r.text})</div>}
          </div>
          {r.hint && tone === 'confirm' && <div data-testid="card-hint" className="mt-2 text-sm text-muted">{r.hint}</div>}
          {others.length > 0 && (
            <div className={others.some((c) => /^[@#]/.test(c.value)) ? 'mt-3 space-y-2' : 'mt-3 flex flex-wrap gap-2'}>
              {others.map((c) => /^[@#]/.test(c.value) ? (
                // people: one per line, with the address that tells them apart
                <button key={c.value} onClick={() => choose(c)} className="block min-h-[48px] w-full rounded-xl border border-line px-3 py-2 text-start active:bg-brand-50">
                  <span className="block font-semibold">{c.label}</span>
                  {c.sub && <span className="block text-sm text-muted">{c.sub}</span>}
                </button>
              ) : (
                <button key={c.value} onClick={() => choose(c)} className="btn-line">{c.label}</button>
              ))}
            </div>
          )}
          {yesNo.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-3">
              {yesNo.map((c) => (
                <button key={c.value} onClick={() => choose(c)} className={`${c.kind === 'yes' ? 'btn-main' : 'btn-line'} py-3 text-lg`}>{c.label}</button>
              ))}
            </div>
          )}
          {listenLeft > 0 && yesNo.length > 0 && (
            <div className="mt-2 h-1 overflow-hidden rounded bg-line"><div className="h-full bg-brand-600" style={{ width: `${(listenLeft / 5000) * 100}%` }} /></div>
          )}
          {r.examples && (
            <div className="mt-3 space-y-1 text-sm text-muted">
              <div className="font-semibold">{t('tryLabel')}</div>
              {r.examples.map((e, i) => <div key={e}>• {msg('en', `ex${i + 1}`)}{r.lang !== 'en' && <> (<bdi>{e}</bdi>)</>}</div>)}
            </div>
          )}
          {r.showFallback && <QuickForm source={source} />}
        </>
      )}
      {a.undo && a.undo.until > now && (
        <div className="mt-3 flex items-center justify-between rounded-xl bg-brand-50 py-1 pe-1 ps-3 text-brand-800">
          <span>✓ {t('saved')}</span>
          <button onClick={a.doUndo} className="btn bg-white px-3 text-brand-700">{t('undoBtn')} ({Math.min(10, Math.ceil((a.undo.until - now) / 1000))})</button>
        </div>
      )}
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
              className={`min-h-[44px] rounded-lg border text-sm font-medium ${mode === m ? 'border-ink bg-ink text-white' : 'border-line bg-white'}`}>{t({ cash: 'mCash', upi: 'mUpi', card: 'mCard' }[m])}</button>
          ))}
        </div>
      )}
      <button disabled={!(total > 0) || over} className="btn-main w-full">{t('go')}</button>
    </form>
  );
}
export type EntryKindChoice = 'add_credit' | 'record_payment';

export function KindSwitch({ kind, set }: { kind: EntryKindChoice; set: (k: EntryKindChoice) => void }) {
  const { t } = useT();
  return (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1">
      {(['add_credit', 'record_payment'] as const).map((k) => (
        <button type="button" key={k} aria-pressed={kind === k} onClick={() => set(k)} className={`min-h-[40px] rounded-lg px-2 font-semibold ${kind === k ? 'bg-white text-brand-700 shadow-card' : 'text-muted'}`}><T k={k === 'add_credit' ? 'kCredit' : 'kPayment'} /></button>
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
