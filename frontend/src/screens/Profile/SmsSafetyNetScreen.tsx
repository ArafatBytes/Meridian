/**
 * SMS Safety Net -- Banglalink SMS as the no-data backup. One plan, two uses:
 *
 *   1. Contact alerts      always shown. Contacts join by text and get your SOS
 *                          and missed-arrival alerts by SMS. Each contact pays
 *                          for their own plan; you don't need one for this.
 *   2. Your phone by SMS   your own plan, by OTP, in three states:
 *        OFF       what it does and what it costs, then a number field
 *        PENDING   "enter the code we sent to ...678"
 *        ON        the text commands and Turn off
 *
 * It is the same plan either way, so ending it on a number also ends any alerts
 * that number gets as someone's contact. Turning it off says so first.
 *
 * The price is stated **before** the number is entered, because verifying the
 * code subscribes the user (Applink activates the subscription on a successful
 * OTP). Consent comes first; the platform's rules and ours both say so.
 */
import React, { useCallback, useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { glassSurface } from '../../theme/surfaces';
import { Aurora } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import Dialog from '../../components/Dialog';
import { useDialog } from '../../components/useDialog';
import { useIsWide } from '../../platform/responsive';
import { copyText, useBodyWidth, useEmbedded } from './webShared';
import { PageHeader } from '../../components/web/PageHeader';
import safetyNetService, {
  DEFAULT_PRICE,
  isBanglalink,
  joinSteps,
  SafetyNetStatus,
} from '../../services/safetyNet.service';

/**
 * Open the phone's SMS app with the short code and the command already typed.
 * Works offline -- which is exactly when SOS-by-text is needed.
 * Android takes `?body=`, iOS takes `&body=`.
 */
function openSms(shortCode: string, body: string): Promise<void> {
  // iPhone Safari takes `&body=` as well, like iOS.
  const iPhoneWeb =
    Platform.OS === 'web' && typeof navigator !== 'undefined' && /iPhone|iPad/.test(navigator.userAgent);
  const sep = Platform.OS === 'ios' || iPhoneWeb ? '&' : '?';
  return Linking.openURL(`sms:${shortCode}${sep}body=${encodeURIComponent(body)}`);
}

const SmsSafetyNetScreen: React.FC = () => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { embedded, openSection } = useEmbedded();
  const wide = useIsWide();
  const bodyWidth = useBodyWidth('form');
  const dialog = useDialog();

  const [net, setNet] = useState<SafetyNetStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  // Set when a code has just been sent in this visit, so the code field shows
  // even before the server's status catches up.
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setNet(await safetyNetService.status());
      setLoadError(null);
    } catch (problem: any) {
      setLoadError(problem?.message || 'Could not load SMS Safety Net.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const sendCode = async () => {
    setFormError(null);
    if (!isBanglalink(phone)) {
      setFormError('Enter a Banglalink number (starts 019 or 014), like 01912345678.');
      return;
    }
    try {
      setBusy(true);
      const sent = await safetyNetService.sendCode(phone);
      setCodeSentTo(sent.number_hint);
      setCode('');
    } catch (problem: any) {
      setFormError(problem?.message);
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setFormError(null);
    if (code.replace(/\D/g, '').length < 4) {
      setFormError('Enter the code from the SMS.');
      return;
    }
    try {
      setBusy(true);
      setNet(await safetyNetService.verify(code));
      setCodeSentTo(null);
      setPhone('');
      setCode('');
    } catch (problem: any) {
      setFormError(problem?.message);
    } finally {
      setBusy(false);
    }
  };

  const confirmTurnOff = () => {
    dialog.show({
      title: 'Turn off your SMS plan?',
      message:
        "The daily charge stops. SOS by text and check-ins by SMS will stop working. If this number gets SMS alerts as someone's emergency contact, those stop too. Your own contacts still get alerts if their plans are on. Push and email keep working.",
      tone: 'warn',
      icon: 'chatbubble-ellipses-outline',
      actions: [
        { label: 'Keep it on' },
        {
          label: 'Turn off',
          primary: true,
          onPress: async () => {
            try {
              setBusy(true);
              setNet(await safetyNetService.turnOff());
            } catch (problem: any) {
              dialog.show({
                title: 'Could not turn it off',
                message: problem?.message || 'Try again in a moment.',
                tone: 'danger',
                icon: 'cloud-offline',
              });
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    });
  };

  const on = net?.status === 'ON';
  const waitingForCode = !on && (codeSentTo !== null || net?.status === 'PENDING');
  const keyword = net?.keyword ?? 'MERIDIAN';
  const shortCode = net?.short_code ?? '21213';
  const activeContacts = net?.contacts.filter(c => c.status === 'active').length ?? 0;
  const price = net?.price ?? DEFAULT_PRICE;
  const stopCommand = `STOP ${keyword.toLowerCase()}`;

  return (
    <View
      style={[
        styles.container,
        { paddingTop: embedded ? 0 : insets.top },
        embedded && { backgroundColor: 'transparent' },
      ]}
    >
      {!embedded && <Aurora intensity="ambient" />}
      {!embedded && wide ? (
        <View style={[bodyWidth ?? { width: '100%', maxWidth: 1120, alignSelf: 'center' }, { paddingHorizontal: space.xl }]}>
          <PageHeader
            section="Profile"
            title="SMS Safety"
            accent="Net"
            lede="SOS and check-ins by text message, for when there's no internet."
            onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
            backLabel="Profile"
          />
        </View>
      ) : null}
      {!embedded && !wide && (
        <View style={styles.header}>
          <TouchableOpacity accessibilityLabel="Go back" onPress={() => navigation.goBack()} hitSlop={12}>
            <Ionicons name="arrow-back" size={24} color={t.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>SMS Safety Net</Text>
          <View style={{ width: 24 }} />
        </View>
      )}

      {net === null && !loadError ? (
        <View style={styles.centre}>
          <ActivityIndicator size="large" color={t.brand} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          // On Android too: the app draws edge to edge, so the system doesn't
          // shrink the screen for the keyboard, and it covered both fields.
          behavior="padding"
        >
          <ScrollView
            contentContainerStyle={[styles.body, bodyWidth, { paddingBottom: insets.bottom + space.xxl }]}
            keyboardShouldPersistTaps="handled"
          >
            {loadError && (
              <View style={styles.errorCard}>
                <Ionicons name="warning-outline" size={18} color={t.danger} />
                <Text style={styles.errorText}>{loadError}</Text>
              </View>
            )}

            {/* ---------------- Part 1: contact alerts (each contact's own plan) */}
            <SectionLabel
              styles={styles}
              number="1"
              title="Contact alerts"
              tag="Contact pays"
              tagColour={t.brand}
              tagBg={`${t.brand}1A`}
            />
            <View style={styles.card}>
              <View style={styles.row}>
                <Ionicons name="people-outline" size={22} color={t.brand} />
                <Text style={[styles.cardTitle, { flex: 1 }]}>
                  Your contacts get your SOS by SMS
                </Text>
              </View>
              <Bullet t={t} styles={styles}>
                When you raise an SOS or miss an arrival, contacts who joined get an SMS with your
                location.
              </Bullet>
              <Bullet t={t} styles={styles}>
                They don't need the app or internet. You don't need your own plan for this.
              </Bullet>
              <Bullet t={t} styles={styles}>
                Each contact pays <Text style={styles.strong}>{price}</Text> from their Banglalink
                balance. It renews daily until they text {stopCommand} to {shortCode}. Make sure
                they agree first.
              </Bullet>
              <View style={styles.steps}>
                <Text style={styles.strongText}>How they join</Text>
                {joinSteps(keyword, shortCode).map((step, i) => (
                  <Text key={step} style={styles.text}>
                    {i + 1}. {step}
                  </Text>
                ))}
                <Text style={styles.small}>
                  If their number already has this plan, they only need step 3.
                </Text>
              </View>

              {net?.available ? (
                <TouchableOpacity
                  style={styles.contactsRow}
                  onPress={() =>
                    openSection ? openSection('EmergencyContacts') : navigation.navigate('EmergencyContacts')
                  }
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.strongText}>
                      {activeContacts === 0
                        ? 'No contact has joined yet'
                        : `${activeContacts} of ${net?.contacts.length ?? 0} contacts get SMS alerts`}
                    </Text>
                    <Text style={styles.small}>
                      {activeContacts === 0 ? 'Invite them from Emergency Contacts' : 'Manage or invite more'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color={t.textSoft} />
                </TouchableOpacity>
              ) : (
                <Text style={styles.small}>Not switched on on this server yet.</Text>
              )}
              <Text style={styles.small}>
                Banglalink numbers only. Email alerts don't need this plan.
              </Text>
            </View>

            {/* ---------------- Part 2: the traveller's own phone (paid plan) */}
            <SectionLabel
              styles={styles}
              number="2"
              title="Your phone by SMS"
              tag={price}
              tagColour={t.brand}
              tagBg={`${t.brand}1A`}
            />
            <View style={styles.card}>
              <View style={styles.row}>
                <Ionicons name="chatbubbles-outline" size={22} color={t.brand} />
                <Text style={[styles.cardTitle, { flex: 1 }]}>Safety without internet</Text>
              </View>
              <Bullet t={t} styles={styles}>
                Journey check-ins reach you by SMS when your data is off.
              </Bullet>
              <Bullet t={t} styles={styles}>
                Text {keyword} SOS to {shortCode} to raise an SOS from your phone, no internet
                needed.
              </Bullet>
              <Bullet t={t} styles={styles}>
                Answer a check-in by texting {keyword} SAFE.
              </Bullet>
              <Bullet t={t} styles={styles}>
                Turn this on first, and the same number can then join as someone's emergency
                contact. You don't pay twice.
              </Bullet>
              <Text style={styles.small}>
                Banglalink numbers only. Push and email keep working as before.
              </Text>
            </View>

            {net && !net.available && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Coming soon</Text>
                <Text style={styles.text}>
                  The SMS plan is not switched on on this server yet.
                </Text>
              </View>
            )}

            {net?.available && on && (
              <>
                <View style={[styles.card, styles.onCard]}>
                  <View style={styles.row}>
                    <Ionicons name="checkmark-circle" size={22} color={t.ok} />
                    <Text style={styles.cardTitle}>Your SMS plan is on</Text>
                  </View>
                  <Text style={styles.text}>
                    Number ending {net.number_hint ?? '...'} · {price} from your Banglalink
                    balance, renewed daily.
                  </Text>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Text these to {shortCode}</Text>
                  <Text style={styles.small}>
                    Works without internet. Send from your Banglalink SIM ending{' '}
                    {net.number_hint ?? '...'}.
                    {wide ? ` Copy a command here, then text it to ${shortCode} from that phone.` : ''}
                  </Text>
                  <Command
                    t={t}
                    styles={styles}
                    shortCode={shortCode}
                    word={`${keyword} SOS`}
                    what="Raise an SOS. Your contacts are alerted."
                    danger
                  />
                  <Command
                    t={t}
                    styles={styles}
                    shortCode={shortCode}
                    word={`${keyword} SAFE`}
                    what="Answer a journey check-in"
                  />
                  {/* Action first: this one is Applink's own platform keyword,
                      handled by Banglalink, not by Meridian (live test). */}
                  <Command
                    t={t}
                    styles={styles}
                    shortCode={shortCode}
                    word={stopCommand}
                    what="End the plan and the daily charge. Also ends alerts you get as a contact."
                  />
                </View>

                <TouchableOpacity style={styles.offButton} onPress={confirmTurnOff} disabled={busy}>
                  <Text style={styles.offButtonText}>Turn off</Text>
                </TouchableOpacity>
              </>
            )}

            {net?.available && !on && !waitingForCode && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Turn on your SMS plan</Text>
                <Text style={styles.text}>
                  Costs <Text style={styles.strong}>{price}</Text> from your Banglalink balance,
                  renewed daily. Cancel any time here or by texting {stopCommand} to {shortCode}.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="01912345678"
                  placeholderTextColor={t.textFaint}
                  keyboardType="phone-pad"
                  value={phone}
                  onChangeText={setPhone}
                  maxLength={16}
                  returnKeyType="send"
                  onSubmitEditing={sendCode}
                />
                {formError && <Text style={styles.formError}>{formError}</Text>}
                <TouchableOpacity style={styles.button} onPress={sendCode} disabled={busy}>
                  {busy ? (
                    <ActivityIndicator color={t.onBrand} />
                  ) : (
                    <Text style={styles.buttonText}>Send code</Text>
                  )}
                </TouchableOpacity>
                <Text style={styles.small}>
                  Entering the code agrees to {price}, renewed daily until you stop it.
                </Text>
                <Text style={styles.small}>
                  Does this number already get alerts as someone's contact? Text {stopCommand} to{' '}
                  {shortCode} from it and wait for the confirmation before you send a code. Turning
                  it on again may cost another {price}, and those alerts stay off until then.
                </Text>
              </View>
            )}

            {net?.available && waitingForCode && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Enter the code</Text>
                <Text style={styles.text}>
                  We sent a code by SMS to the number ending{' '}
                  {codeSentTo ?? net.number_hint ?? '...'}. It lasts 5 minutes. Entering it turns
                  on your SMS plan for {price}, renewed daily.
                </Text>
                <TextInput
                  style={[styles.input, styles.codeInput]}
                  placeholder="123456"
                  placeholderTextColor={t.textFaint}
                  keyboardType="number-pad"
                  value={code}
                  onChangeText={setCode}
                  maxLength={8}
                  returnKeyType="done"
                  onSubmitEditing={verify}
                  autoFocus
                />
                {formError && <Text style={styles.formError}>{formError}</Text>}
                <TouchableOpacity style={styles.button} onPress={verify} disabled={busy}>
                  {busy ? (
                    <ActivityIndicator color={t.onBrand} />
                  ) : (
                    <Text style={styles.buttonText}>Verify and turn on</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    setCodeSentTo(null);
                    setFormError(null);
                    setNet(n => (n ? { ...n, status: 'OFF' } : n));
                  }}
                >
                  <Text style={styles.link}>Use a different number, or send a new code</Text>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
      <Dialog {...dialog.props} />
    </View>
  );
};

const Bullet: React.FC<{ t: Palette; styles: any; children: React.ReactNode }> = ({
  t,
  styles,
  children,
}) => (
  <View style={styles.bullet}>
    <Ionicons name="checkmark" size={16} color={t.brand} style={{ marginTop: 2 }} />
    <Text style={[styles.text, { flex: 1 }]}>{children}</Text>
  </View>
);

/** "1  Contact alerts   [Contact pays]" -- the heading over each of the two parts. */
const SectionLabel: React.FC<{
  styles: any;
  number: string;
  title: string;
  tag?: string;
  tagColour: string;
  tagBg: string;
}> = ({ styles, number, title, tag, tagColour, tagBg }) => (
  <View style={styles.sectionLabel}>
    <View style={styles.sectionNumber}>
      <Text style={styles.sectionNumberText}>{number}</Text>
    </View>
    <Text style={styles.sectionTitle}>{title}</Text>
    {tag ? (
      <View style={[styles.tag, { backgroundColor: tagBg }]}>
        <Text style={[styles.tagText, { color: tagColour }]}>{tag}</Text>
      </View>
    ) : null}
  </View>
);

/**
 * One text command: what to send, what it does, and two ways to send it --
 * "Text it" opens the SMS app pre-filled (one tap, works offline), and the copy
 * icon is the fallback for typing it on another phone.
 */
const Command: React.FC<{
  t: Palette;
  styles: any;
  shortCode: string;
  word: string;
  what: string;
  danger?: boolean;
}> = ({ t, styles, shortCode, word, what, danger }) => {
  const [copied, setCopied] = useState(false);
  const wide = useIsWide();
  const colour = danger ? t.danger : t.brand;
  const copy = async () => {
    await copyText(word);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  return (
    <View style={styles.command}>
      <View style={{ flex: 1 }}>
        {/* Selectable: on a laptop the user may copy it by hand. */}
        <Text selectable style={styles.commandWord}>{word}</Text>
        <Text style={styles.small}>{what}</Text>
      </View>
      {wide ? (
        // A laptop can't open an SMS app, so the command is shown to copy and
        // send from the phone with the SIM.
        <TouchableOpacity
          accessibilityLabel={`Copy ${word}`}
          onPress={copy}
          style={[styles.textIt, { borderColor: colour }]}
        >
          <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={colour} />
          <Text style={[styles.textItLabel, { color: colour }]}>{copied ? 'Copied' : 'Copy'}</Text>
        </TouchableOpacity>
      ) : (
      <>
      <TouchableOpacity
        accessibilityLabel={`Copy ${word}`}
        hitSlop={8}
        onPress={copy}
        style={styles.iconButton}
      >
        <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={t.textSoft} />
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityLabel={`Text ${word} to ${shortCode}`}
        onPress={() => openSms(shortCode, word).catch(() => undefined)}
        style={[styles.textIt, { borderColor: colour }]}
      >
        <Ionicons name="chatbubble-outline" size={14} color={colour} />
        <Text style={[styles.textItLabel, { color: colour }]}>Text it</Text>
      </TouchableOpacity>
      </>
      )}
    </View>
  );
};

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.xl,
      paddingVertical: space.lg,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.line,
    },
    headerTitle: { ...type.heading, color: t.text },
    centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    body: { padding: space.xl, gap: space.lg },
    card: { ...glassSurface(t), padding: space.lg, gap: space.sm },
    onCard: { borderColor: t.ok, borderWidth: 1 },
    row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    rowBetween: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
    sectionLabel: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      marginTop: space.sm,
      marginBottom: -space.xs,
    },
    sectionNumber: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: t.brand,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sectionNumberText: { ...type.caption, fontFamily: fontFamily.bodySemi, color: t.onBrand },
    sectionTitle: { ...type.bodyStrong, color: t.text, flexShrink: 1 },
    tag: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 2 },
    tagText: { ...type.caption, fontFamily: fontFamily.bodySemi },
    contactsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.line,
      paddingTop: space.sm,
      marginTop: space.xs,
    },
    steps: { gap: space.xs, marginTop: space.xs },
    strongText: { ...type.small, fontFamily: fontFamily.bodySemi, color: t.text },
    cardTitle: { ...type.bodyStrong, color: t.text },
    text: { ...type.small, color: t.text, lineHeight: 20 },
    strong: { fontFamily: fontFamily.bodySemi },
    small: { ...type.caption, color: t.textSoft },
    bullet: { flexDirection: 'row', gap: space.sm, alignItems: 'flex-start' },
    input: {
      ...type.body,
      color: t.text,
      borderWidth: 1,
      borderColor: t.line,
      borderRadius: radius.md,
      paddingHorizontal: space.lg,
      paddingVertical: space.md,
      backgroundColor: t.surface,
    },
    codeInput: { letterSpacing: 6, textAlign: 'center', fontFamily: fontFamily.bodySemi },
    formError: { ...type.small, color: t.danger },
    button: {
      backgroundColor: t.brand,
      borderRadius: radius.md,
      paddingVertical: space.md,
      alignItems: 'center',
      minHeight: 46,
      justifyContent: 'center',
    },
    buttonText: { ...type.bodyStrong, color: t.onBrand },
    link: { ...type.small, color: t.brand, textAlign: 'center', marginTop: space.xs },
    command: {
      flexDirection: 'row',
      alignItems: 'center',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.line,
      paddingTop: space.sm,
      gap: space.sm,
    },
    iconButton: { padding: 6 },
    textIt: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      borderWidth: 1,
      borderRadius: radius.pill,
      paddingHorizontal: space.md,
      paddingVertical: 6,
    },
    textItLabel: { ...type.small, fontFamily: fontFamily.bodySemi },
    commandWord: { ...type.body, fontFamily: fontFamily.bodySemi, color: t.text, letterSpacing: 0.5 },
    offButton: {
      borderWidth: 1,
      borderColor: t.danger,
      borderRadius: radius.md,
      paddingVertical: space.md,
      alignItems: 'center',
    },
    offButtonText: { ...type.bodyStrong, color: t.danger },
    errorCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      backgroundColor: `${t.danger}11`,
      borderRadius: radius.md,
      padding: space.lg,
    },
    errorText: { ...type.small, color: t.danger, flex: 1 },
  });

export default SmsSafetyNetScreen;
