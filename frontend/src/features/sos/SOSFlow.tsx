/**
 * The modals an SOS puts on screen: the camera, the progress overlay, then the
 * outcome.
 *
 * Separate from `useSOS` so that a screen adds SOS with one element rather than
 * forty lines of copied JSX — which is how `MapScreen` ended up with a red button
 * and no implementation behind it (defect 14).
 *
 * Both dialogs are `Sheet`s, so they are made of the same material as the rest
 * of the app. They used to be bare `<View backgroundColor: t.surface>` cards,
 * which is why opening one dropped the user out of the new UI and into a grey
 * box — see the note at the top of `Sheet.tsx`.
 */
import React from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { fontFamily, radius, space, type } from '../../theme/type';
import { Sheet } from '../../components/motion';
import Dialog from '../../components/Dialog';
import { TAB_BAR_HEIGHT } from '../../navigation/metrics';
// The palette is `t` throughout this file, so the translator is `tr`. See the
// note on naming in `i18n/useT.ts`.
import { useT } from '../../i18n';
import { SOSCameraModal } from '../../components/SOSCameraModal';
import { offerSmsFallback, smsFact } from './smsFact';
import type { SmsFallbackState, SosController } from './useSOS';

/**
 * One fact about the send.
 *
 * `value` is a string, not a number, because "Not recorded" belongs in the same
 * column as "2" — the row is "what happened to the video", and the answer is
 * sometimes a count and sometimes a state.
 *
 * It takes the palette from the hook rather than from a prop: `useStyles` exists
 * so that a file's sub-components can each reach the theme without `styles`
 * being threaded down through them.
 */
const Fact: React.FC<{
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  value: string;
  muted?: boolean;
}> = ({ icon, label, value, muted }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);

  return (
    <View style={styles.fact}>
      <Ionicons
        name={icon}
        size={18}
        color={muted ? t.textFaint : t.textSoft}
        style={styles.factIcon}
      />
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={[styles.factValue, muted && styles.factValueMuted]}>{value}</Text>
    </View>
  );
};

/**
 * What the SMS fallback has to say, once it has been tried. B20.
 *
 * Every branch names what the person should do next, because this component is
 * reached only after the normal alert has already failed -- so "something went
 * wrong" is information they already have, and the only useful sentence is the
 * one about what is left to try.
 *
 * The success case is phrased as an instruction, not a confirmation. The
 * composer opening is not the message being sent, and `Play` will not let it be
 * (see `smsFallback.ts`); a line reading "Text sent" here would be the single
 * most dangerous lie this app could tell.
 */
/**
 * The one button that can still reach somebody by text. B20.
 *
 * Shared by both halves of the outcome sheet, which it was not when the server
 * did not send texts of its own. It is now reached two ways:
 *
 * * **the failure sheet** -- the request never got to the server, so nothing
 *   was emailed and nothing was texted;
 * * **the success sheet, when `smsSent === 0`** -- the alert went out but no
 *   text did, because SMS is not configured, no contact's number parsed, or the
 *   gateway refused.
 *
 * One component for both because the button is the same promise in both places,
 * and `SmsNotice`'s rule -- that a composer opening is never reported as a
 * message sent -- has to hold identically in both. Two copies of this block is
 * how one of them eventually says "Sent".
 */
const SmsFallbackButton: React.FC<{ sos: SosController }> = ({ sos }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const tr = useT();
  const busy = sos.sms.phase === 'preparing';

  return (
    <>
      {/*
        The button says "Text" rather than "Retry by SMS": the person reading it
        is not debugging a transport, they are trying to reach their sister.
      */}
      <TouchableOpacity
        style={styles.smsButton}
        onPress={sos.sendBySms}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={tr('sms.buttonAria')}
        accessibilityHint={tr('sms.buttonHint')}
        accessibilityState={{ disabled: busy, busy }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={t.onBrand} />
        ) : (
          <>
            <Ionicons name="chatbubble-ellipses" size={18} color={t.onBrand} />
            <Text style={styles.smsButtonText}>{tr('sms.button')}</Text>
          </>
        )}
      </TouchableOpacity>

      <SmsNotice state={sos.sms} />
    </>
  );
};

const SmsNotice: React.FC<{ state: SmsFallbackState }> = ({ state }) => {
  const styles = useStyles(makeStyles);
  const tr = useT();
  if (state.phase !== 'done') return null;

  const { outcome } = state;
  switch (outcome.kind) {
    case 'composer-opened':
      return (
        <Text style={styles.smsNotice}>
          {tr('sms.opened', { names: outcome.recipients.map(c => c.name).join(', ') })}
        </Text>
      );
    case 'no-contacts':
      return <Text style={styles.smsNoticeWarn}>{tr('sms.noContacts')}</Text>;
    case 'no-usable-number':
      return <Text style={styles.smsNoticeWarn}>{tr('sms.noUsableNumber')}</Text>;
    case 'unavailable':
      return <Text style={styles.smsNoticeWarn}>{outcome.message}</Text>;
  }
};

export const SOSFlow: React.FC<{ sos: SosController }> = ({ sos }) => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const result = sos.result;
  const ok = result?.ok === true;
  // What the sheet may say about the text message the server sent. The rule --
  // never print a count for a channel that did not run -- lives in `smsFact.ts`
  // with its own test, because it is the same rule B18 had to put back into the
  // map badge and it is not one to leave inside a ternary in JSX.
  const sms = smsFact(result ?? { smsSent: 0, smsAttempted: 0 });
  const textedSomebody = sms.kind === 'count' && sms.sent > 0;
  const busyLabel =
    sos.stage === 'sending' ? tr('sos.alertingShort') : tr('sos.uploadingShort');

  return (
    <>
      <SOSCameraModal
        visible={sos.cameraVisible}
        onClose={sos.cancel}
        onVideoRecorded={sos.onVideoRecorded}
        onError={sos.onCameraError}
      />

      {/*
        Dismissable, not cancellable. Sending an SOS can take a while on a weak
        connection -- the server is talking to an SMTP relay -- and a full-screen
        modal through all of it means the person cannot look at the map, their
        contacts, or anything else, at the one moment they most need to. Hiding
        it leaves the upload exactly where it was and moves it to the pill below.

        `onClose` is `minimize`, so Android's back button puts it in the corner
        rather than doing nothing. The scrim is not tappable: a stray touch
        should not hide a send in progress.
      */}
      <Sheet
        visible={sos.sending && !sos.minimized}
        onClose={sos.minimize}
        padding={space.xl}
        contentStyle={styles.centred}
        style={styles.busyPane}
      >
        <ActivityIndicator size="large" color={t.dangerInk} />
        <Text style={styles.title}>
          {sos.stage === 'sending' ? tr('sos.alerting') : tr('sos.uploading')}
        </Text>

        <View style={styles.barTrack}>
          <View style={[styles.barFill, { width: `${sos.progress}%` }]} />
        </View>
        <Text style={styles.percent}>{tr('sos.percentComplete', { percent: sos.progress })}</Text>

        <Text style={styles.subtitle}>
          {sos.stage === 'sending' ? tr('sos.doNotCloseSending') : tr('sos.doNotClose')}
        </Text>

        <TouchableOpacity
          style={styles.hide}
          onPress={sos.minimize}
          accessibilityRole="button"
          accessibilityLabel={tr('sos.keepUsingAppHint')}
        >
          <Ionicons name="chevron-down" size={16} color={t.textSoft} />
          <Text style={styles.hideText}>{tr('sos.keepUsingApp')}</Text>
        </TouchableOpacity>
      </Sheet>

      {/*
        The send, in a corner. Bottom left on purpose: the SOS button is bottom
        right on every screen that has one, and covering that button during a
        send is the one thing this element must never do.

        Not inside a `Modal`. It is rendered from the app root already, so it
        floats over whatever screen is showing and survives a tab change --
        while a transparent full-screen Modal would swallow touches on Android,
        which is exactly what this change exists to stop.

        `Math.max(insets.bottom, 10)` is the floating tab bar's own offset,
        repeated here because the pill lives at the app root and so sits beneath
        the bar unless it is lifted past it. The two have to agree, and the bar
        is the floor.
      */}
      {sos.sending && sos.minimized && (
        <TouchableOpacity
          style={[styles.pill, { bottom: Math.max(insets.bottom, 10) + TAB_BAR_HEIGHT + space.sm }]}
          onPress={sos.expand}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={tr('sos.pillAria', {
            label: busyLabel,
            percent: sos.progress,
          })}
        >
          <ActivityIndicator size="small" color={t.dangerInk} />
          <View style={styles.pillBody}>
            <Text style={styles.pillLabel} numberOfLines={1}>
              {busyLabel}
            </Text>
            <View style={styles.pillTrack}>
              <View style={[styles.pillFill, { width: `${sos.progress}%` }]} />
            </View>
          </View>
          <Text style={styles.pillPercent}>{sos.progress}%</Text>
        </TouchableOpacity>
      )}

      {/*
        The outcome. This replaced an `Alert.alert`, which put the single most
        important moment in the product behind a grey system dialog that could
        not show the counts as anything but a sentence with a newline in it.
      */}
      <Sheet visible={result !== null} onClose={sos.dismissResult} contentStyle={styles.centred}>
        <View style={[styles.badge, { backgroundColor: ok ? t.okSoft : t.dangerSoft }]}>
          <Ionicons
            name={ok ? 'checkmark-circle' : 'alert-circle'}
            size={44}
            color={ok ? t.okInk : t.dangerInk}
          />
        </View>

        <Text style={styles.resultTitle}>{ok ? tr('sos.sent') : tr('sos.notSent')}</Text>

        {ok && result ? (
          <>
            <Text style={styles.resultLead}>
              {/*
                Either channel reaching somebody counts. Before the server sent
                texts there was only one channel, so `contactsNotified` was the
                whole answer; now an SOS whose email failed and whose texts went
                would have read "nobody was reachable" to somebody whose sister
                had just been texted.
              */}
              {result.contactsNotified > 0 || result.smsSent > 0
                ? tr('sos.sentLead')
                : tr('sos.sentNobodyLead')}
            </Text>

            <View style={styles.facts}>
              <Fact
                icon="people"
                label={tr('sos.factContacts')}
                value={String(result.contactsNotified)}
                muted={result.contactsNotified === 0}
              />
              {/*
                The text message, which the server now sends on every alert
                alongside the email -- no tap, nothing for the user to do.
                Shown as its own fact because the two channels fail
                independently: SMTP can be down while the gateway is up, and
                somebody looking at this sheet is entitled to know which half
                of their alert actually left.

                `{sent} of {attempted}` rather than a tick, because a partial
                send is the common real outcome -- one contact's number does not
                parse, or one message is refused -- and "Sent" over two of three
                contacts is the kind of rounding this sheet does not do.
              */}
              <Fact
                icon="chatbubble-ellipses"
                label={tr('sos.factSms')}
                value={
                  sms.kind === 'not-sent'
                    ? tr('sos.smsNotSent')
                    : tr('sos.smsCount', {
                        sent: String(sms.sent),
                        attempted: String(sms.attempted),
                      })
                }
                muted={!textedSomebody}
              />
              {/*
                This was "Police stations nearby", a count, and it read `0` on
                every SOS ever sent — the app telling the user, at the most
                frightening moment it has, that it had looked for police near
                them and found none. It had not looked: police emailing was off.

                It looks now, so the tile is back as a *name*. The server emails
                the one Dhaka city thana whose jurisdiction the caller's
                coordinates fall in — the same station `thana.py` would print on
                their General Diary, which is the one they would walk into.

                `null` outside Dhaka city, and the tile says "None in range"
                rather than "0". A zero invites the reading "there are no police
                near you"; the truth is that this list is Dhaka city only.
              */}
              <Fact
                icon="shield"
                label={tr('sos.factPolice')}
                // The station's own name is never translated. It is a proper
                // noun that has to match the sign on the building and the name
                // `thana.py` prints on the General Diary.
                value={result.policeStation ?? tr('sos.policeNoneInRange')}
                muted={!result.policeStation}
              />
              {/*
                Where police also appear is the General Diary: `thana.py` names
                the station to file at, on the GD screen where the user can
                correct it. Same function, same answer, by construction.
              */}
              <Fact
                icon="videocam"
                label={tr('sos.factVideo')}
                value={
                  result.videoAttached ? tr('sos.videoAttached') : tr('sos.videoNotRecorded')
                }
                muted={!result.videoAttached}
              />
            </View>

            {/*
              Said plainly rather than hidden. Zero contacts means the alert
              reached nobody, which the person needs to know now — not the
              next time they need it.
            */}
            {result.contactsNotified === 0 && !textedSomebody && (
              <Text style={styles.resultNote}>{tr('sos.addAContact')}</Text>
            )}

            {/*
              The alert went out, but no text did. Said plainly, and then the
              composer is offered -- the same button as on the failure sheet,
              for a narrower reason.

              Offered whenever `smsSent === 0`, including when the server never
              tried. `smsFallback.textableContacts` accepts a looser number than
              the server's parser does, deliberately: the composer puts the
              number in front of a human who can see and correct it before
              pressing send, where the server sends blind and so must refuse
              anything it is not certain of.
            */}
            {offerSmsFallback(result) && (
              <>
                {sms.kind === 'count' && (
                  <Text style={styles.resultNote}>{tr('sos.smsFailedNote')}</Text>
                )}
                {/*
                  The server's own words, untranslated and quiet. Like the
                  thana's name, this string is not ours to render in Bangla --
                  it comes from the backend in English, and inventing a
                  translation for "the account has run out of balance" risks
                  saying something the server did not.
                */}
                {result.smsError && (
                  <Text style={styles.resultDetail}>{result.smsError}</Text>
                )}
                <SmsFallbackButton sos={sos} />
              </>
            )}
          </>
        ) : (
          <>
            <Text style={styles.resultLead}>{result?.message}</Text>

            {/*
              B20. The one thing still worth trying when the server could not be
              reached: a text message, which needs no data connection and no
              working backend.

              It is offered here and nowhere else, because this is the only
              place in the app where we know for certain that (a) the normal
              path failed and (b) somebody is looking at the screen. Both
              conditions matter -- see the note on `sendBySms`.

              The button says "Text" rather than "Retry by SMS": the person
              reading it is not debugging a transport, they are trying to reach
              their sister.
            */}
            <SmsFallbackButton sos={sos} />
          </>
        )}

        <TouchableOpacity
          style={[styles.button, { backgroundColor: ok ? t.ok : t.danger }]}
          onPress={sos.dismissResult}
          accessibilityRole="button"
          accessibilityLabel={ok ? tr('common.done') : tr('common.close')}
        >
          <Text style={styles.buttonText}>{ok ? tr('common.done') : tr('common.close')}</Text>
        </TouchableOpacity>
      </Sheet>

      {/*
        The camera could not record, and the alert went out without a video.
        Previously an `Alert.alert`, which is the one surface in this flow that
        is not the app's own — appearing, in a grey system box, in the middle of
        the most frightening thing the product does.
      */}
      <Dialog
        visible={sos.cameraNotice !== null}
        title={tr('sos.sendingWithoutVideo')}
        message={sos.cameraNotice ?? ''}
        tone="warn"
        icon="videocam-off"
        onClose={sos.dismissCameraNotice}
      />
    </>
  );
};

/**
 * Themed, not module-level.
 *
 * Every colour is a palette token rather than a literal, which is what makes
 * these surfaces follow the mode. Note the absence of `fontWeight` throughout:
 * the weight lives in the family name, because on Android a custom family
 * paired with a weight resolves to a variant that is not bundled and falls back
 * to Roboto. `theme.ui.test.ts` fails the build on that pairing.
 */
const makeStyles = (t: Palette) =>
  StyleSheet.create({
    centred: { alignItems: 'center' },
    // Narrower than a `Sheet` would be by default: a progress card is a line of
    // text and a bar, and at 420 it reads as a mostly-empty box.
    busyPane: { maxWidth: 340 },

    title: {
      ...type.heading,
      color: t.text,
      marginTop: space.md,
      textAlign: 'center',
    },
    subtitle: {
      ...type.small,
      color: t.textSoft,
      textAlign: 'center',
    },
    barTrack: {
      width: 200,
      height: 8,
      backgroundColor: t.fillStrong,
      borderRadius: 4,
      marginTop: space.md,
      marginBottom: space.xs,
      overflow: 'hidden',
    },
    barFill: {
      height: '100%',
      backgroundColor: t.brand,
      borderRadius: 4,
    },
    percent: {
      ...type.caption,
      color: t.textSoft,
      marginBottom: space.sm,
    },
    hide: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: space.lg,
      paddingVertical: space.sm,
      paddingHorizontal: space.md,
      borderRadius: radius.pill,
      backgroundColor: t.fillSoft,
    },
    hideText: {
      ...type.label,
      color: t.textSoft,
      marginLeft: space.xs,
    },

    // ------------------------------------------------------------- the pill --
    pill: {
      position: 'absolute',
      left: space.lg,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: t.surface,
      borderRadius: radius.pill,
      paddingVertical: space.sm,
      paddingHorizontal: space.md,
      borderWidth: StyleSheet.hairlineWidth * 2,
      borderColor: t.line,
      // `boxShadow`, not `elevation`: see the note in `Glass.tsx`.
      boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 16, color: t.shadow }],
    },
    // A fixed width, not content-sized: "Uploading evidence" and "Alerting
    // contacts" are different lengths, and a pill that resized itself mid-send
    // would twitch at the stage change.
    pillBody: {
      width: 128,
      marginHorizontal: space.sm,
    },
    pillLabel: {
      ...type.caption,
      fontFamily: fontFamily.bodySemi,
      color: t.text,
    },
    pillTrack: {
      height: 3,
      marginTop: 4,
      borderRadius: 2,
      backgroundColor: t.fillStrong,
      overflow: 'hidden',
    },
    pillFill: {
      height: '100%',
      backgroundColor: t.danger,
      borderRadius: 2,
    },
    pillPercent: {
      ...type.caption,
      fontFamily: fontFamily.bodySemi,
      color: t.textSoft,
      // Room for "100%" so the pill does not shrink as the number grows.
      minWidth: 34,
      textAlign: 'right',
    },

    // ----------------------------------------------------------- the outcome --
    // A tinted disc rather than a bare glyph: it gives the icon a size of its
    // own so the sheet reads as one object at a glance, which matters when the
    // person looking at it is not calm. The tints are the palette's own soft
    // state colours, so the disc stays readable in dark mode instead of glowing.
    badge: {
      width: 72,
      height: 72,
      borderRadius: radius.pill,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: space.md,
    },
    resultTitle: {
      ...type.title,
      color: t.text,
      textAlign: 'center',
    },
    resultLead: {
      ...type.small,
      color: t.textSoft,
      textAlign: 'center',
      marginTop: space.xs,
    },
    facts: {
      alignSelf: 'stretch',
      marginTop: space.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.line,
    },
    fact: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingVertical: space.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.line,
    },
    factIcon: {
      marginRight: space.sm,
    },
    // `flex: 1` on the label, so the value stays pinned to the right edge
    // however long the label is — a column, not three words that drift.
    factLabel: {
      ...type.small,
      color: t.textSoft,
      flex: 1,
    },
    factValue: {
      ...type.small,
      fontFamily: fontFamily.bodySemi,
      color: t.text,
    },
    factValueMuted: {
      fontFamily: fontFamily.body,
      color: t.textFaint,
    },
    resultNote: {
      ...type.caption,
      color: t.warnInk,
      textAlign: 'center',
      marginTop: space.sm,
    },
    // The server's own sentence, which is diagnostic rather than instructive --
    // "the account has run out of balance" is for whoever runs the deployment.
    // Quieter than `resultNote` so it reads as detail under the instruction,
    // not as a second instruction competing with it.
    resultDetail: {
      ...type.caption,
      color: t.textFaint,
      textAlign: 'center',
      marginTop: space.xs,
    },

    // --------------------------------------------------- the SMS fallback --
    // `brand`, not `danger`. The sheet behind it is already a failure, and a
    // second red element would read as a second thing going wrong rather than
    // as the way out. This is the one hopeful control on the screen.
    smsButton: {
      alignSelf: 'stretch',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: space.lg,
      paddingVertical: space.md,
      borderRadius: radius.md,
      backgroundColor: t.brand,
      // 48 tall rather than content-sized. This is the control a person taps
      // while their hands are shaking, and the platform minimum is 44.
      minHeight: 48,
    },
    smsButtonText: {
      ...type.bodyStrong,
      color: t.onBrand,
      marginLeft: space.sm,
    },
    smsNotice: {
      ...type.caption,
      color: t.textSoft,
      textAlign: 'center',
      marginTop: space.sm,
    },
    smsNoticeWarn: {
      ...type.caption,
      color: t.warnInk,
      textAlign: 'center',
      marginTop: space.sm,
    },
    button: {
      alignSelf: 'stretch',
      marginTop: space.lg,
      paddingVertical: space.md,
      borderRadius: radius.md,
      alignItems: 'center',
    },
    // `onBrand`, not white: in dark mode `ok` and `danger` are light enough that
    // white text on them is unreadable, and `onBrand` is the token that flips.
    buttonText: {
      ...type.bodyStrong,
      color: t.onBrand,
    },
  });
