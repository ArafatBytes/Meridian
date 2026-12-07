/**
 * Web version of `recognizer.ts`: the Web Speech API behind the same small
 * surface the voice feature already uses (`start`, `abort`, `addListener`, ...).
 *
 * Differences from the phone, all deliberate and all shown to the user:
 *  - It only listens while the tab is open (nothing runs in a closed tab).
 *  - Chrome and Edge send the audio to the browser vendor's speech service;
 *    there is no on-device mode. `supportsOnDeviceRecognition()` therefore says
 *    false, and the Guardian screen tells the user so next to the switch.
 *    Meridian itself never uploads or stores the audio.
 *  - There is no loudness event in the Web Speech API, so the shout gate is fed
 *    from a Web Audio analyser on the same microphone, scaled to the phone's
 *    -2..10 range so the same threshold and meter work.
 */

type Handler = (payload: any) => void;

const Ctor: any =
  typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    : undefined;

/** Whether this browser has speech recognition at all. */
export function isWebSpeechSupported(): boolean {
  return Boolean(Ctor);
}

/** RMS (0..1) to the phone's -2..10 scale: silence ~ -2, talking ~ 3, shouting ~ 7+. */
export function rmsToLoudness(rms: number): number {
  const db = 20 * Math.log10(Math.max(rms, 1e-5));
  return Math.max(-2, Math.min(10, (db + 60) / 5 - 2));
}

const listeners = new Map<string, Set<Handler>>();
const emit = (event: string, payload: any) => listeners.get(event)?.forEach(h => h(payload));

let recognition: any = null;
let stream: MediaStream | null = null;
let audioCtx: AudioContext | null = null;
let meterTimer: ReturnType<typeof setInterval> | null = null;
/** Sessions in a row that ended in a service error with nothing heard. */
let deadSessions = 0;

function stopMeter() {
  if (meterTimer) clearInterval(meterTimer);
  meterTimer = null;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  audioCtx?.close().catch(() => {});
  audioCtx = null;
}

async function startMeter(intervalMillis: number) {
  if (meterTimer || !navigator.mediaDevices?.getUserMedia) return;
  try {
    // Raw level: auto-gain would flatten exactly the difference a shout makes.
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
    });
    const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
    audioCtx = new AC();
    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 1024;
    audioCtx.createMediaStreamSource(stream).connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    meterTimer = setInterval(() => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i += 1) sum += data[i] * data[i];
      emit('volumechange', { value: rmsToLoudness(Math.sqrt(sum / data.length)) });
    }, intervalMillis);
  } catch {
    // No level means the shout gate can never open, which fails safe: no trigger.
  }
}

const shim = {
  isRecognitionAvailable: () => Boolean(Ctor),
  supportsOnDeviceRecognition: () => false,
  async getSupportedLocales() {
    return { locales: ['en-US', 'en-GB', 'en-IN', 'bn-BD'], installedLocales: ['en-US', 'en-GB', 'en-IN', 'bn-BD'] };
  },
  async requestPermissionsAsync() {
    deadSessions = 0; // a fresh arm gets a fresh chance
    try {
      const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
      probe.getTracks().forEach(track => track.stop());
      return { granted: true };
    } catch {
      return { granted: false };
    }
  },
  start(options: any = {}) {
    if (!Ctor) throw new Error('This browser has no speech recognition.');
    if (deadSessions >= 3) {
      throw new Error('The browser speech service is not responding.');
    }
    // Detach the old session first so its late `end` doesn't look like ours.
    if (recognition) {
      recognition.onend = recognition.onerror = recognition.onresult = recognition.onstart = null;
      try { recognition.abort(); } catch { /* already stopped */ }
    }
    const r = new Ctor();
    r.lang = options.lang || 'en-US';
    r.continuous = options.continuous !== false;
    r.interimResults = options.interimResults !== false;
    r.maxAlternatives = 1;
    r.onstart = () => emit('start', {});
    r.onresult = (e: any) => {
      const list = e.results[e.results.length - 1];
      const transcript = list?.[0]?.transcript ?? '';
      deadSessions = 0;
      emit('result', { results: [{ transcript }], isFinal: Boolean(list?.isFinal) });
    };
    r.onerror = (e: any) => {
      if (e.error === 'network' || e.error === 'service-not-allowed') deadSessions += 1;
      emit('error', { error: e.error, message: e.message });
    };
    r.onend = () => emit('end', {});
    recognition = r;
    if (options.volumeChangeEventOptions?.enabled) {
      void startMeter(options.volumeChangeEventOptions.intervalMillis ?? 150);
    }
    r.start();
  },
  stop() {
    recognition?.stop?.();
  },
  abort() {
    try {
      recognition?.abort?.();
    } catch {
      // already stopped
    }
    recognition = null;
    stopMeter();
  },
  addListener(event: string, handler: Handler) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event)!.add(handler);
    return { remove: () => listeners.get(event)?.delete(handler) };
  },
};

export function getRecognizer(): any {
  return Ctor ? shim : null;
}

export function isRecognizerAvailable(): boolean {
  return Boolean(Ctor);
}

export function onRecognizerEvent(
  event: 'result' | 'end' | 'error' | 'start' | 'volumechange',
  handler: (payload: never) => void,
): () => void {
  return shim.addListener(event, handler as Handler).remove;
}

export async function downloadOfflineModel(): Promise<{ status: string; message: string }> {
  throw new Error('Language packs are an Android feature. In the browser there is nothing to install.');
}
