/**
 * The pure parts of web push: key decoding, where a click goes, and what the
 * Alerts screen says when notifications cannot work yet.
 */

jest.mock('../../services/api.service', () => ({ __esModule: true, default: {} }));

import { alertPathFor, tapFromClick, urlBase64ToUint8Array, webPushProblem, type WebPushSupport } from './webPush';

const support = (over: Partial<WebPushSupport> = {}): WebPushSupport => ({
  supported: true,
  isIos: false,
  standalone: false,
  needsInstall: false,
  permission: 'default',
  ...over,
});

describe('urlBase64ToUint8Array', () => {
  it('decodes a base64url VAPID key without padding', () => {
    // 65-byte uncompressed P-256 point, as served by GET /notifications/web-push/key.
    const key = 'BGcZj_EYssVw3pu4Fp7D9H_5qDMMgPvVmexmHCXRIGLUcusTfvcuoA0srWGmGttpZiw5D2jFO9IVD3Ogk0-Mzis';
    const bytes = urlBase64ToUint8Array(key);
    expect(bytes.length).toBe(65);
    expect(bytes[0]).toBe(0x04);
  });
});

describe('alertPathFor', () => {
  it('opens the map on the flag for a risk alert', () => {
    expect(alertPathFor({ type: 'risk_alert', flagId: 'a b' })).toBe('/map?flagId=a%20b');
    expect(alertPathFor({ type: 'risk_alert' })).toBe('/map');
  });
  it('opens the journey for a check-in and the Alerts screen for anything else', () => {
    expect(alertPathFor({ type: 'journey_check_in' })).toBe('/map/journey');
    expect(alertPathFor({ type: 'test' })).toBe('/profile/alerts');
  });
});

describe('tapFromClick', () => {
  it('keeps the journey id and the pressed action', () => {
    const tap = tapFromClick({ data: { type: 'journey_check_in', journeyId: 'j1' }, action: 'journey_ok' });
    expect(tap).toMatchObject({ type: 'journey_check_in', journeyId: 'j1', actionIdentifier: 'journey_ok' });
  });
  it('treats a plain click as no action, which a check-in reads as an answer', () => {
    expect(tapFromClick({ data: { type: 'journey_check_in', journeyId: 'j1' }, action: '' }).actionIdentifier).toBeUndefined();
  });
  it('ignores fields of the wrong type', () => {
    expect(tapFromClick({ data: { type: 'risk_alert', lat: '23', flagId: 5 } })).toMatchObject({
      lat: undefined,
      flagId: undefined,
    });
  });
});

describe('webPushProblem', () => {
  it('tells iPhone users to add Meridian to the Home Screen', () => {
    const msg = webPushProblem({ support: support({ isIos: true, needsInstall: true, supported: false }), subscribed: false, serverEnabled: true });
    expect(msg).toMatch(/Home Screen/);
  });
  it('reports a blocked permission, the server switch, and a missing subscription, in that order of importance', () => {
    expect(webPushProblem({ support: support({ permission: 'denied' }), subscribed: false, serverEnabled: true })).toMatch(/blocked/);
    expect(webPushProblem({ support: support(), subscribed: false, serverEnabled: false })).toMatch(/not switched on/);
    expect(webPushProblem({ support: support({ permission: 'granted' }), subscribed: false, serverEnabled: true })).toMatch(/not registered/);
  });
  it('is null when everything works', () => {
    expect(webPushProblem({ support: support({ permission: 'granted' }), subscribed: true, serverEnabled: true })).toBeNull();
  });
});
