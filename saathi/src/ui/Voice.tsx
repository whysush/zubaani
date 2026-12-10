// Downloading, trying and removing the built-in voice models.
import { useAssistantCtx } from '../useAssistant';
import { T, useT } from '../useT';
import { builtInSupported, cancelDownload, download, downloadEars, earsFor, partner, PackState, removeDownload, usePack } from '../voice/builtin';
import { packMB, PackId } from '../voice/modelStore';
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

export function VoiceSettings() {
  const { lang } = useT();
  return (
    <div className="border-t border-line [&>li]:border-b [&>li]:border-line [&>li]:!px-0">
      {builtInSupported() && earsFor(lang).map((l) => <PackRow key={l} id={l} title={<><T k="voiceTitle" />: {langInfo(l).name}</>} help={<T k="voiceHelp" below />} />)}
      {builtInSupported() && (lang === 'hi' || lang === 'en') && <PackRow id="voice" title={<T k="naturalVoice" />} help={<T k="naturalHelp" below />} />}
      <div className="p-4 text-sm">
        <T k="wisprOk" />
        {builtInSupported() && <a href={`${import.meta.env.BASE_URL}licences.txt`} target="_blank" rel="noopener" className="mt-1 block text-xs text-muted underline">Voice model licences</a>}
      </div>
    </div>
  );
}
