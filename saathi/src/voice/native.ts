// Bridge to the native Android app (not in this repository). On the web, `native` is null.
import { Capacitor, PluginListenerHandle, registerPlugin } from '@capacitor/core';

export interface NativeResult { alternatives: string[]; error?: 'empty' | 'network' | 'unsupported' | 'cancelled' }
interface ZubaaniPlugin {
  /** Which screen this is. The lock screen and the bubble are separate Android activities. */
  surface(): Promise<{ surface: 'app' | 'lock' | 'bubble' }>;
  closeSurface(): Promise<void>;
  listen(o: { lang: string }): Promise<{ started: boolean; reason?: 'permission' | 'unsupported' }>;
  stopListening(): Promise<void>;
  cancelListening(): Promise<void>;
  speak(o: { text: string; lang: string }): Promise<{ spoken: boolean }>;
  stopSpeaking(): Promise<void>;
  setBubble(o: { on: boolean }): Promise<{ on: boolean }>;
  setLockMic(o: { on: boolean }): Promise<{ on: boolean }>;
  syncReminders(o: { items: { id: string; at: number; title: string; text: string }[] }): Promise<void>;
  shareFile(o: { name: string; text: string }): Promise<void>;
  /** The speech models inside the app, run natively (Saathi app). */
  asrLoad(o: { langs: string[] }): Promise<void>;
  asrRun(o: { lang: string; features: string; frames: number; valid: number }): Promise<{ scores: string; time: number; size: number }>;
  addListener(e: 'partial', f: (d: { text: string }) => void): Promise<PluginListenerHandle>;
  addListener(e: 'level', f: (d: { value: number }) => void): Promise<PluginListenerHandle>;
  addListener(e: 'result', f: (d: NativeResult) => void): Promise<PluginListenerHandle>;
}

export const native: ZubaaniPlugin | null = Capacitor.isNativePlatform() ? registerPlugin<ZubaaniPlugin>('Zubaani') : null;
