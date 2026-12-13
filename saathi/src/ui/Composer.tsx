// The one place to talk or type, always at the bottom of the screen, like a chat app.
// Dictated text (Wispr Flow, a phone keyboard's mic) arrives in one go and is sent by itself.
import { FormEvent, useEffect, useRef, useState } from 'react';
import { useAssistantCtx } from '../useAssistant';
import { useShop } from '../store';
import { examplesFor } from '../core/trades';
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
  // On a phone the dock is one big "Hold to speak" button; the keyboard button opens the text box.
  const [typing, setTyping] = useState(false);
  const hint = yesNo && (listening || a.reply) ? 'Say “haan” or “nahi”, or tap' : dictated && shop.settings.autoSendFlow ? 'Sending…' : `Speak or type: “${examplesFor(shop.profile)[0]}”`;
  if (a.reply?.form?.at === 'phone') return null; // typed in the form's own box
  if (!typing) {
    return (
      <div data-testid="composer" className="flex gap-2.5 px-5 pb-3">
        <MicButton source={source} pill />
        <button type="button" aria-label="Type instead" title="Type instead" data-testid="type-instead" onClick={() => { setTyping(true); setTimeout(() => ref.current?.focus(), 0); }}
          className="grid h-16 w-16 shrink-0 place-items-center rounded-full bg-fill2 active:bg-brand-100"><Icon name="keyboard" size={24} stroke={1.7} /></button>
      </div>
    );
  }
  return (
    <form data-testid="composer" onSubmit={(e) => { e.preventDefault(); submit(); }} className="flex items-center gap-2.5 px-5 pb-3">
      <div className={`flex h-16 min-w-0 flex-1 items-center rounded-full border bg-fill ps-5 transition focus-within:border-ink ${dictated || listening ? 'border-ink' : 'border-transparent'}`}>
        <input
          ref={ref}
          value={text}
          onInput={onInput}
          onChange={() => undefined}
          placeholder={hint}
          aria-label="Speak or type"
          dir="auto"
          enterKeyHint="send"
          className="h-full min-w-0 flex-1 bg-transparent text-[17px] outline-none placeholder:text-muted focus-visible:outline-none"
        />
        {text.trim() && <button type="submit" aria-label="Send" className="me-2 grid h-12 w-12 shrink-0 place-items-center rounded-full bg-ink text-white"><Icon name="send" size={20} className="rtl:-scale-x-100" /></button>}
      </div>
      <MicButton source={source} size={64} />
    </form>
  );
}
