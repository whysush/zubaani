// Downloading, trying and removing the built-in voice models.
import { store, useShop } from '../store';
import { useAssistantCtx } from '../useAssistant';
import { T, useT } from '../useT';
import { builtInSupported, cancelDownload, download, downloadEars, earsFor, partner, PackState, removeDownload, usePack } from '../voice/builtin';
import { packMB, PackId } from '../voice/modelStore';
import { geminiOffered, useGemini } from '../voice/gemini';
import { browserSpeech } from '../voice/mic';
import { speak } from '../voice/speak';
import { Lang } from '../core/lang/langs';
import { msg } from '../core/lang/messages';
import { langInfo } from '../core/lang/langs';
import { Icon } from './kit';

function Download({ id, pack, start, mb }: { id: PackId; pack: PackState; start?: () => void; mb?: number }) {
  const { t } = useT();
  if (pack.status === 'downloading') {
    return (
      <div className="mt-3">
        <div className="h-2 overflow-hidden rounded bg-line"><div className="h-full bg-ink transition-all" style={{ width: `${pack.percent}%` }} /></div>
        <div className="mt-1 flex items-center justify-between text-sm">
          <span role="status" data-testid={`percent-${id}`}><T k="downloading" p={{ n: pack.percent }} /></span>
          <button onClick={() => cancelDownload(id)} className="btn px-3 text-sm">{t('stopIt')}</button>
        </div>
      </div>
    );
  }
  return (
    <>
      {pack.error && <div role="alert" className="mt-2 text-sm text-red-700"><T k={pack.error === 'space' ? 'noSpace' : 'dlFailed'} /></div>}
      <button data-testid={`download-${id}`} disabled={pack.status === 'checking'} onClick={start ?? (() => download(id))} className="btn-main mt-3 w-full"><span><T k="download" p={{ n: mb ?? packMB(id) }} /></span></button>
    </>
  );
}

/** Shown when the mic is tapped before the built-in voice is there. Hindi and English come together. */
export function VoiceSetup() {
  const a = useAssistantCtx();
  const { t, lang } = useT();
  const own = usePack(lang), second = partner(lang), other = usePack(second ?? lang);
  if (!a.voiceSetup || !builtInSupported()) return null;
  const both = !!second;
  const ready = own.status === 'ready' && other.status === 'ready';
  const now: Lang = own.status === 'ready' && second ? second : lang; // the one being downloaded
  const pack = now === lang ? own : other;
  const names = earsFor(lang).map((l) => langInfo(l).name).join(' + ');
  return (
    <div data-testid="voice-setup" className="card relative mx-3 mt-3 p-4">
      <button onClick={a.closeVoiceSetup} aria-label={t('close')} className="absolute end-1 top-1 grid h-11 w-11 place-items-center text-muted"><Icon name="close" size={18} /></button>
      <div className="pe-9 font-semibold"><T k="voiceTitle" />: {names}</div>
      {ready ? <div role="status" className="mt-1">✓ <T k="voiceReady" /></div> : (
        <>
          <div className="mt-1 text-sm text-muted"><T k="voiceHelp" below /></div>
          {/* one button for what is still missing */}
          <Download id={now} pack={pack} start={() => downloadEars(lang)} mb={both ? earsFor(lang).filter((l) => (l === lang ? own : other).status !== 'ready').reduce((n, l) => n + packMB(l), 0) : undefined} />
        </>
      )}
    </div>
  );
}

function PackRow({ id, title, help }: { id: PackId; title: React.ReactNode; help: React.ReactNode }) {
  const { t, lang } = useT();
  const pack = usePack(id);
  return (
    <div className="p-4">
      <div className="font-semibold">{title}</div>
      <div className="text-sm text-muted">{help}</div>
      {pack.status === 'ready' ? (
        <div className="mt-2 flex items-center justify-between gap-2">
          {id === 'voice'
            ? <button onClick={() => speak(msg(lang === 'hi' ? 'hi' : 'en', 'ex1'), lang === 'hi' ? 'hi' : 'en')} className="btn-line">{t('hearIt')}</button>
            : <span>✓ <T k="voiceReady" /></span>}
          <button onClick={() => removeDownload(id)} className="btn px-3 text-sm text-muted">{t('remove')}</button>
        </div>
      ) : <Download id={id} pack={pack} />}
    </div>
  );
}

/** Standard: Google's recogniser in the browser or phone. Smart: Gemini. Each one steps in for the other. */
function EngineChoice() {
  const { settings } = useShop(), gemini = useGemini(), online = browserSpeech() === 'online';
  const smartOk = gemini === 'on';
  const chosen = online && settings.onlineSpeech === false ? undefined : smartOk && (settings.voiceEngine === 'smart' || !online) ? 'smart' : online ? 'standard' : undefined;
  const rows = [
    ['standard', 'Standard', online ? 'Fast, for everyday use' : 'Works in Chrome and Edge, not in this browser', online],
    ['smart', 'Smart', smartOk ? 'Better with long or mixed sentences' : gemini === 'refused' ? 'The key was not accepted' : 'Turn on Online understanding first', smartOk],
  ] as const;
  return (
    <div role="radiogroup" aria-label="Voice recognition" className="border-b border-line p-4">
      <div className="font-semibold">Voice recognition</div>
      <div className="text-sm text-muted">If one is not available, the other takes over. Both use Google's online services.</div>
      {rows.map(([id, title, sub, ok]) => (
        <button key={id} role="radio" data-testid={`engine-${id}`} aria-checked={chosen === id} disabled={!ok}
          onClick={() => store.update((d) => ({ ...d, settings: { ...d.settings, voiceEngine: id, ...(online && { onlineSpeech: true }) } }))}
          className="mt-2 flex min-h-[52px] w-full items-center gap-3 text-start disabled:opacity-50">
          <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border-2 ${chosen === id ? 'border-ink' : 'border-muted'}`}>{chosen === id && <span className="h-2.5 w-2.5 rounded-full bg-ink" />}</span>
          <span><span className="block">{title}</span><span className="block text-sm text-muted">{sub}</span></span>
        </button>
      ))}
    </div>
  );
}

export function VoiceSettings() {
  const { lang } = useT();
  return (
    <div className="border-t border-line [&>li]:border-b [&>li]:border-line [&>li]:!px-0">
      {geminiOffered && <EngineChoice />}
      {builtInSupported() && earsFor(lang).map((l) => <PackRow key={l} id={l} title={<><T k="voiceTitle" />: {langInfo(l).name}</>} help={<T k="voiceHelp" below />} />)}
      {builtInSupported() && (lang === 'hi' || lang === 'en') && <PackRow id="voice" title={<T k="naturalVoice" />} help={<T k="naturalHelp" below />} />}
      <div className="p-4 text-sm">
        <T k="wisprOk" />
        {builtInSupported() && <a href={`${import.meta.env.BASE_URL}licences.txt`} target="_blank" rel="noopener" className="mt-1 block text-xs text-muted underline">Voice model licences</a>}
      </div>
    </div>
  );
}
