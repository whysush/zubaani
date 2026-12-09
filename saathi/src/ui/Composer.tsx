// The one place to talk or type, always at the bottom of the screen, like a chat app.
// Dictated text (Wispr Flow, a phone keyboard's mic) arrives in one go and is sent by itself.
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useAssistantCtx } from '../useAssistant';
import { useShop } from '../store';
import { tradeOf } from '../core/trades';
import { Source } from '../core/types';
import { MicButton } from './Assistant';
import { Icon } from './kit';

export function Composer({ source = 'app' }: { source?: Source }) {
  const a = useAssistantCtx();
  const shop = useShop();
  const [text, setText] = useState('');
  const [dictated, setDictated] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const timer = useRef<number>();
  const prevLen = useRef(0);
  const trade = tradeOf(shop.profile?.trade);
  const listening = a.listenWindowUntil > Date.now();
  const yesNo = !!a.reply?.chips?.some((c) => c.kind === 'yes');

  useEffect(() => { if (a.focusTick && window.matchMedia('(pointer: fine)').matches) ref.current?.focus(); }, [a.focusTick]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const submit = (value = text) => {
    window.clearTimeout(timer.current);
    const v = value.trim();
    if (!v) return;
    a.send(v, source);
    setText(''); prevLen.current = 0; setDictated(false);
  };
  const onInput = (e: FormEvent<HTMLInputElement>) => {
    const ne = e.nativeEvent as InputEvent;
    const value = (e.target as HTMLInputElement).value;
    const inserted = value.length - prevLen.current;
    prevLen.current = value.length;
    setText(value);
    const looks = value.trim() !== '' && (inserted >= 6 || ne.inputType === 'insertFromPaste' || ne.inputType === 'insertReplacementText') && (/\s/.test(value.trim()) || ne.inputType === 'insertFromPaste');
    setDictated(looks);
    window.clearTimeout(timer.current);
    if (looks && shop.settings.autoSendFlow) timer.current = window.setTimeout(() => submit(value), 900);
  };
  const hint = a.mic.listening ? 'Listening… tap the mic to stop' : yesNo && (listening || a.reply) ? 'Say “haan” or “nahi”, or tap' : dictated && shop.settings.autoSendFlow ? 'Sending…' : `Speak or type: “${trade.examples[0]}”`;
  return (
    <form data-testid="composer" onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-center gap-2 px-3 pb-2 pt-2">
      <div className={`flex min-w-0 flex-1 items-center rounded-full border bg-white ps-4 transition focus-within:border-ink ${dictated || listening ? 'border-ink' : 'border-line'}`}>
        <input
          ref={ref}
          value={text}
          onInput={onInput}
          onChange={() => undefined}
          placeholder={hint}
          aria-label="Speak or type"
          dir="auto"
          enterKeyHint="send"
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted/70 focus-visible:outline-none"
        />
        {text.trim() && <button type="submit" aria-label="Send" className="me-1 grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="send" size={20} className="rtl:-scale-x-100" /></button>}
      </div>
      <MicButton source={source} size={52} />
    </form>
  );
}
