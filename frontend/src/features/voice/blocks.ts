/**
 * Why the voice guard cannot listen, as a code rather than a sentence. B20.
 *
 * ## Why this file exists
 *
 * `preflight()` has eight ways to refuse, and each one has a sentence for the
 * user. Before B20 it returned the sentence, and the Guardian screen worked out
 * which refusal it was holding by looking for English inside it:
 *
 *     meters.unavailable?.includes('language pack')
 *
 * That is how the "Install pack" button knew to appear. It also means that the
 * moment the sentence is translated, the check finds nothing and the button
 * disappears — for the one refusal that has a remedy, and for exactly the users
 * who are reading the Bangla. Nothing would fail; the button would simply not be
 * there.
 *
 * So the code travels and the screen translates. A code cannot be
 * mistranslated, the compiler knows the whole set, and the message is looked up
 * at render — which also means a language switch updates a refusal already on
 * screen instead of leaving the old language in place until it is re-armed.
 */
import type { StringKey } from '../../i18n';

/** Every way the guard can refuse to listen. */
export type VoiceBlock =
  | 'platform'
  | 'devBuild'
  | 'noRecogniser'
  | 'cloudOnly'
  | 'noLanguagePack'
  | 'micDenied'
  | 'noPhrases'
  | 'micBusy'
  | 'micGone'
  | 'micRevoked';

/** The sentence for each, in the catalogue. */
export const VOICE_BLOCK_KEY: Record<VoiceBlock, StringKey> = {
  platform: 'voice.blockPlatform',
  devBuild: 'voice.blockDevBuild',
  noRecogniser: 'voice.blockNoRecogniser',
  cloudOnly: 'voice.blockCloudOnly',
  noLanguagePack: 'voice.blockNoPack',
  micDenied: 'voice.blockMicDenied',
  noPhrases: 'voice.blockNoPhrases',
  micBusy: 'voice.blockMicBusy',
  micGone: 'voice.blockMicGone',
  micRevoked: 'voice.blockMicRevoked',
};
