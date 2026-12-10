// Settings → Smarter understanding: the owner's own Claude API key, kept on this device.
import { useState } from 'react';
import { AI_MODELS, AiModel, aiKey, aiModel, setAiKey, setAiModel, testKey } from '../core/ai';
import { Group } from './kit';

export function AiSettings() {
  const [saved, setSaved] = useState(!!aiKey());
  const [key, setKey] = useState('');
  const [model, setModel] = useState<AiModel>(aiModel());
  const [state, setState] = useState<'' | 'checking' | 'ok' | 'auth' | 'network' | 'other'>('');
  const save = async () => {
    if (!key.trim()) return;
    setState('checking');
    const r = await testKey(key, model);
    setState(r);
    if (r === 'ok') { setAiKey(key); setAiModel(model); setSaved(true); setKey(''); }
  };
  return (
    <Group title="Smarter understanding (Claude)">
      <div className="py-4 text-[15px] leading-normal">
        <p className="text-muted">Saathi understands most sentences by itself, offline. With Claude switched on, sentences it doesn't catch (hurried, half-heard, oddly put, other languages) go to Claude, and Saathi still reads everything back before saving.</p>
        {saved ? (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <span data-testid="ai-on" className="font-semibold">✓ On</span>
            <select aria-label="Claude model" value={model} onChange={(e) => { const m = e.target.value as AiModel; setModel(m); setAiModel(m); }} className="cursor-pointer rounded-[12px] bg-white px-3 py-2 text-[14px]">
              {AI_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
            </select>
            <button onClick={() => { setAiKey(''); setSaved(false); setState(''); }} className="min-h-[40px] text-[14px] text-muted underline underline-offset-[3px]">Switch off and forget the key</button>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            <input data-testid="ai-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="Anthropic API key (sk-ant-…)" className="w-full rounded-[12px] bg-white px-3 py-3 text-[15px] outline-none" />
            <div className="flex flex-wrap items-center gap-3">
              <select aria-label="Claude model" value={model} onChange={(e) => setModel(e.target.value as AiModel)} className="cursor-pointer rounded-[12px] bg-white px-3 py-2 text-[14px]">
                {AI_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
              <button data-testid="ai-save" onClick={save} disabled={!key.trim() || state === 'checking'} className="btn-main px-5 py-2 disabled:opacity-40">{state === 'checking' ? 'Checking…' : 'Switch on'}</button>
            </div>
            {state === 'auth' && <p role="alert" className="text-[14px]">That key was refused. Copy it again from console.anthropic.com.</p>}
            {state === 'network' && <p role="alert" className="text-[14px]">Couldn't reach Claude. Check the internet and try again.</p>}
            {state === 'other' && <p role="alert" className="text-[14px]">Something went wrong. Try again in a moment.</p>}
            <p className="text-[13px] text-muted">The key stays on this device and is not in backups. Only sentences Saathi didn't catch go to Claude: roughly ₹1 each on Opus, a few paise on Haiku, charged to your Anthropic account.</p>
          </div>
        )}
      </div>
    </Group>
  );
}
