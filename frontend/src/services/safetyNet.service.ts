/**
 * SMS Safety Net -- Applink (Banglalink) SMS as a no-data backup.
 *
 * One paid plan, priced per day, for two roles:
 *
 *   - an emergency contact, who then gets SOS and missed-arrival alerts by SMS
 *     with no app and no data. They join by text: START, A, then their code;
 *   - the traveller, whose own phone then works without data: check-ins by SMS
 *     and SOS / SAFE by text. They turn it on in the app, by OTP.
 *
 * Each person pays for their own number. One plan covers both roles on it, so
 * ending it ends both.
 *
 * Everything goes through the backend: Applink only accepts calls from the
 * server's allow-listed IP, and its credentials must never be in the app.
 */
import apiService from './api.service';
import { messageOf } from './casework.service';

export type SafetyNetState = 'ON' | 'OFF' | 'PENDING';
export type ContactSmsState = 'none' | 'invited' | 'active' | 'stopped';

export interface ContactSms {
  contact_id: string;
  name: string;
  status: ContactSmsState;
  /** Only while an invite is live. */
  invite_code: string | null;
  invite_expires_at: string | null;
  linked_at: string | null;
}

export interface SafetyNetStatus {
  /** False until the server has Applink credentials. */
  available: boolean;
  short_code: string;
  keyword: string;
  status: SafetyNetState;
  applink_status: string | null;
  /** Last three digits of the verified number. */
  number_hint: string | null;
  contacts: ContactSms[];
  /** What a day of the plan costs, tax included, e.g. "Tk 1.39 a day incl. tax". */
  price?: string;
}

export interface Invite {
  contact_id: string;
  code: string;
  expires_in_days: number;
  /** Ready to put in the phone's share sheet. */
  message: string;
}

/** Shown if the server doesn't send a price. Keep in step with APPLINK_PRICE. */
export const DEFAULT_PRICE = 'Tk 1.39 a day incl. tax';

/**
 * What a contact texts to join, in order. The same steps as the server's invite.
 *
 * START and A come first: until someone has subscribed, Applink answers their
 * texts itself, so their code would never reach us.
 */
export function joinSteps(keyword: string, shortCode: string, code?: string | null): string[] {
  const word = keyword.toLowerCase();
  return [
    `Text START ${word} to ${shortCode}`,
    'Reply A to the SMS they get, within 60 minutes',
    `Text ${word} join ${code || 'CODE'} to ${shortCode}`,
  ];
}

/** `"tel:8801912345678"`-style text the user types, minus anything but digits and +. */
export function tidyPhone(raw: string): string {
  return raw.replace(/[^\d+]/g, '');
}

/** Banglalink numbers start 019 or 014. Mirrors the server's check, for instant feedback. */
export function isBanglalink(raw: string): boolean {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('880')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  return d.length === 10 && (d.startsWith('19') || d.startsWith('14'));
}

class SafetyNetService {
  async status(): Promise<SafetyNetStatus> {
    try {
      return (await apiService.get<any>('/applink/safety-net')) as unknown as SafetyNetStatus;
    } catch (error) {
      throw new Error(messageOf(error, 'Could not load SMS Safety Net.'));
    }
  }

  async sendCode(phone: string): Promise<{ number_hint: string; expires_in_seconds: number }> {
    try {
      return (await apiService.post<any>('/applink/safety-net/code', {
        phone: tidyPhone(phone),
      })) as any;
    } catch (error) {
      throw new Error(messageOf(error, 'Could not send a code.'));
    }
  }

  async verify(code: string): Promise<SafetyNetStatus> {
    try {
      return (await apiService.post<any>('/applink/safety-net/verify', {
        code: code.replace(/\D/g, ''),
      })) as unknown as SafetyNetStatus;
    } catch (error) {
      throw new Error(messageOf(error, 'Could not check the code.'));
    }
  }

  async turnOff(): Promise<SafetyNetStatus> {
    try {
      return (await apiService.post<any>('/applink/safety-net/off')) as unknown as SafetyNetStatus;
    } catch (error) {
      throw new Error(messageOf(error, 'Could not turn it off.'));
    }
  }

  async invite(contactId: string): Promise<Invite> {
    try {
      return (await apiService.post<any>(
        `/applink/contacts/${contactId}/invite`,
      )) as unknown as Invite;
    } catch (error) {
      throw new Error(messageOf(error, 'Could not create an invite.'));
    }
  }
}

export const safetyNetService = new SafetyNetService();
export default safetyNetService;
