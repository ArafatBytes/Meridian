/**
 * Dictation in the browser, through the Web Speech API (Chrome, Edge, Safari).
 *
 * It only works while the page is open, and Chrome sends the audio to its own
 * speech service, so the screen says so. Typing the phrase always works.
 */
const Recognition: any =
  typeof window !== 'undefined'
    ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    : undefined;

export const webSpeechSupported = (): boolean => !!Recognition;

/** Listen once and resolve with what was said ('' if nothing was heard). */
export function dictateOnceWeb(): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!Recognition) {
      reject(new Error('This browser cannot listen. Type the phrase instead.'));
      return;
    }
    const rec = new Recognition();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    let heard = '';
    rec.onresult = (e: any) => {
      heard = e.results?.[0]?.[0]?.transcript ?? '';
    };
    rec.onerror = (e: any) => {
      if (e.error === 'no-speech' || e.error === 'aborted') return;
      reject(
        new Error(
          e.error === 'not-allowed' || e.error === 'service-not-allowed'
            ? 'Microphone access was blocked. Allow it in the address bar, or type the phrase.'
            : 'Could not listen just now. Type the phrase instead.',
        ),
      );
    };
    rec.onend = () => resolve(heard.trim());
    try {
      rec.start();
    } catch {
      reject(new Error('Could not start listening. Type the phrase instead.'));
    }
  });
}
