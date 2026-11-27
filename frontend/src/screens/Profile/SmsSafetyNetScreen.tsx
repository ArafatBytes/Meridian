/**
 * SMS Safety Net -- Banglalink SMS as the no-data backup. Two parts:
 *
 *   1. Contact alerts, FREE   always shown. Contacts join the free MeriAlert app
 *                             (START mguard, then their code) and get your SOS
 *                             and missed-arrival alerts by SMS. Nothing to turn on.
 *   2. Your phone by SMS      the paid plan, by OTP, in three states:
 *        OFF       what it does and what it costs, then a number field
 *        PENDING   "enter the code we sent to ...678"
 *        ON        the text commands and Turn off
 *
 * Split because the two have different payers: a contact never pays for
 * someone else's safety, and the traveller's plan is only for their own phone
 * working without data.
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
import * as Clipboard from 'expo-clipboard';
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
import safetyNetService, {
  isBanglalink,
  SafetyNetStatus,
} from '../../services/safetyNet.service';

// The plan is Tk 1 a day since 27 Nov (was Tk 10 a month). Banglalink adds tax
// on top -- Tk 10 showed as Tk 13.90 in Applink's welcome SMS -- so say so.
const PRICE = 'Tk 1 a day (+ tax)';

/**
 * Open the phone's SMS app with the short code and the command already typed.
 * Works offline -- which is exactly when SOS-by-text is needed.
 * Android takes `?body=`, iOS takes `&body=`.
 */
function openSms(shortCode: string, body: string): Promise<void> {
  const sep = Platform.OS === 'ios' ? '&' : '?';
  return Linking.openURL(`sms:${shortCode}${sep}body=${encodeURIComponent(body)}`);
}

const SmsSafetyNetScreen: React.FC = () => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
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
        'You will stop being charged. Check-ins by SMS and SOS by text stop working. Your contacts still get your SOS alerts by SMS, free. Push and email keep working.',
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
  const contactsAvailable = net?.contacts_available ?? net?.available ?? false;
  const contactsFree = net?.contacts_free ?? false;
  const contactKeyword = net?.contacts_keyword ?? keyword.toLowerCase();

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <Aurora intensity="ambient" />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12}>
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>SMS Safety Net</Text>
        <View style={{ width: 24 }} />
      </View>

      {net === null && !loadError ? (
        <View style={styles.centre}>
          <ActivityIndicator size="large" color={t.brand} />
        </View>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xxl }]}
            keyboardShouldPersistTaps="handled"
          >
            {loadError && (
              <View style={styles.errorCard}>
                <Ionicons name="warning-outline" size={18} color={t.danger} />
                <Text style={styles.errorText}>{loadError}</Text>
              </View>
            )}

            {/* ---------------- Part 1: contact alerts (free, nothing to turn on) */}
            <SectionLabel
              styles={styles}
              number="1"
              title="Contact alerts"
              tag={contactsFree ? 'FREE' : undefined}
              tagColour={t.ok}
              tagBg={t.okSoft}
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
                They don't need the app or internet.
                {contactsFree ? ' Free for them and for you.' : ''}
              </Bullet>
              <Bullet t={t} styles={styles}>
                {contactsFree
                  ? `To join, they text START ${contactKeyword} to ${shortCode}, then the code you send them.`
                  : `To join, they text the code you send them to ${shortCode}.`}
              </Bullet>

              {contactsAvailable ? (
                <TouchableOpacity
                  style={styles.contactsRow}
                  onPress={() => navigation.navigate('EmergencyContacts')}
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
              <Text style={styles.small}>Banglalink numbers only.</Text>
            </View>

            {/* ---------------- Part 2: the traveller's own phone (paid plan) */}
            <SectionLabel
              styles={styles}
              number="2"
              title="Your phone by SMS"
              tag={PRICE}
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
                    Number ending {net.number_hint ?? '...'} · {PRICE} from your Banglalink balance.
                  </Text>
                </View>

                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Text these to {shortCode}</Text>
                  <Text style={styles.small}>
                    Works without internet. Send from your Banglalink SIM ending{' '}
                    {net.number_hint ?? '...'}.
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
                    word={`STOP ${keyword.toLowerCase()}`}
                    what="Turn your SMS plan off and stop the charge"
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
                  Costs <Text style={styles.strong}>{PRICE}</Text>, charged to your Banglalink
                  balance. Cancel any time here or by texting STOP {keyword.toLowerCase()} to {shortCode}.
                </Text>
                <TextInput
                  style={styles.input}
                  placeholder="01912345678"
                  placeholderTextColor={t.textFaint}
                  keyboardType="phone-pad"
                  value={phone}
                  onChangeText={setPhone}
                  maxLength={16}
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
                  Entering the code agrees to {PRICE}.
                </Text>
              </View>
            )}

            {net?.available && waitingForCode && (
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Enter the code</Text>
                <Text style={styles.text}>
                  We sent a code by SMS to the number ending{' '}
                  {codeSentTo ?? net.number_hint ?? '...'}. It lasts 5 minutes. Entering it turns
                  on your SMS plan for {PRICE}.
                </Text>
                <TextInput
                  style={[styles.input, styles.codeInput]}
                  placeholder="123456"
                  placeholderTextColor={t.textFaint}
                  keyboardType="number-pad"
                  value={code}
                  onChangeText={setCode}
                  maxLength={8}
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

/** "1  Contact alerts   [FREE]" -- the heading over each of the two parts. */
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
  const colour = danger ? t.danger : t.brand;
  return (
    <View style={styles.command}>
      <View style={{ flex: 1 }}>
        <Text style={styles.commandWord}>{word}</Text>
        <Text style={styles.small}>{what}</Text>
      </View>
      <TouchableOpacity
        accessibilityLabel={`Copy ${word}`}
        hitSlop={8}
        onPress={async () => {
          await Clipboard.setStringAsync(word);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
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
