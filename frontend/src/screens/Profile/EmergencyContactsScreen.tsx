import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Platform,
  ScrollView,
  TouchableWithoutFeedback,
  Keyboard,
  Share,
} from 'react-native';
import safetyNetService, {
  ContactSms,
  DEFAULT_PRICE,
  joinSteps,
  SafetyNetStatus,
} from '../../services/safetyNet.service';
import { Ionicons } from '@expo/vector-icons';
// `expo-contacts/legacy`, not `expo-contacts`.
//
// SDK 57 moved expo-contacts to a class-based API and deprecated the old
// function API with a hard throw:
//   "Method presentContactPickerAsync imported from expo-contacts is
//    deprecated. Use the new class-based API or import the legacy API from
//    expo-contacts/legacy."
//
// The new API has no contact picker at all -- it exposes Contact/Container/
// Group classes plus permissions, and the only picker-like thing is
// <ContactAccessButton>, which is iOS 18+ only and a different interaction
// (a button that surfaces contacts matching a query). There is no cross-platform
// replacement for presentContactPickerAsync yet, so the legacy entry point is
// the correct target rather than a workaround.
//
// This will need revisiting when the legacy module is removed. The screen's
// manual-entry modal already covers the same need, so the fallback is a UX
// regression, not a broken feature.
import * as Contacts from 'expo-contacts/legacy';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Dialog from '../../components/Dialog';
import { useDialog } from '../../components/useDialog';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { glassBar, glassSurface, lift } from '../../theme/surfaces';
import { Aurora, Sheet } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import { useAuthStore } from '../../store';
import { supabase } from '../../lib/supabase';
import { EmergencyContact } from '../../types';
import { ProfileStackParamList } from '../../types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capabilities } from '../../platform/capabilities';
import { useIsWide } from '../../platform/responsive';
import { canWebShare, copyText, useEmbedded, webShare } from './webShared';
import { PageHeader } from '../../components/web/PageHeader';
import { pickWebContact } from './webContacts';

type EmergencyContactsScreenNavigationProp = NativeStackNavigationProp<
  ProfileStackParamList,
  'EmergencyContacts'
>;

interface Props {
  navigation: EmergencyContactsScreenNavigationProp;
}

const EmergencyContactsScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const { user } = useAuthStore();
  const insets = useSafeAreaInsets();
  const { embedded } = useEmbedded();
  const wide = useIsWide();
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  // SMS Safety Net: each contact's SMS state, from the server. Null while
  // loading or when the server is unreachable -- the list still works, the
  // SMS row just doesn't show.
  const [safetyNet, setSafetyNet] = useState<SafetyNetStatus | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    fetchEmergencyContacts();
  }, []);

  const dialog = useDialog();

  const fetchSmsStates = async () => {
    try {
      setSafetyNet(await safetyNetService.status());
    } catch {
      setSafetyNet(null);
    }
  };

  const smsFor = (contactId: string): ContactSms | undefined =>
    safetyNet?.contacts.find(c => c.contact_id === contactId);

  const showInviteToCopy = (contact: EmergencyContact, message: string) => {
    dialog.show({
      title: `Invite ${contact.name}`,
      message: `Send them this message in a text or chat:

${message}`,
      tone: 'info',
      icon: 'chatbubble-ellipses-outline',
      actions: [
        { label: 'Close' },
        { label: 'Copy message', primary: true, onPress: () => { copyText(message); } },
      ],
    });
  };

  const inviteBySms = async (contact: EmergencyContact) => {
    try {
      setInvitingId(contact.id);
      const invite = await safetyNetService.invite(contact.id);
      // The phone's own share sheet: the traveller sends this from their own
      // SMS or WhatsApp. Meridian never texts someone who hasn't opted in.
      if (Platform.OS === 'web') {
        // Phones in a browser get the share sheet. A laptop has nothing to
        // share to, so show the message to copy and paste into any chat.
        // A closed share sheet is the user's choice: nothing more to show.
        if (!wide && canWebShare()) await webShare(invite.message);
        else showInviteToCopy(contact, invite.message);
      } else {
        await Share.share({ message: invite.message });
      }
      fetchSmsStates();
    } catch (error: any) {
      dialog.show({
        title: 'Could not create the invite',
        message: error?.message || 'Try again in a moment.',
        tone: 'danger',
        icon: 'chatbubble-ellipses-outline',
      });
    } finally {
      setInvitingId(null);
    }
  };

  // `showSpinner` false for pull-to-refresh, which has its own indicator: the
  // full-screen spinner would unmount the list mid-gesture.
  const fetchEmergencyContacts = async (showSpinner = true) => {
    try {
      if (showSpinner) setIsLoading(true);
      const { data, error } = await supabase
        .from('emergency_contacts')
        .select('*')
        .eq('user_id', user?.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setContacts(data || []);
      await fetchSmsStates();
    } catch (error: any) {
      dialog.show({
        title: 'Could not load your contacts',
        message: 'The server did not answer. Check your connection and try again.',
        tone: 'danger',
        icon: 'cloud-offline',
      });
      console.error('Error fetching emergency contacts:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const requestContactsPermission = async () => {
    const { status } = await Contacts.requestPermissionsAsync();
    return status === 'granted';
  };

  // Chrome on Android only. Phone numbers come back in any format, so turn
  // +880 1X... into the 01X... the rest of the app stores. Anything missing
  // (most contacts have no email) goes to the form to finish by hand.
  const pickContactFromBrowser = async () => {
    try {
      const picked = await pickWebContact();
      if (!picked) return;
      let digits = picked.phone.replace(/\D/g, '');
      if (digits.startsWith('880')) digits = `0${digits.slice(3)}`;
      setContactName(picked.name.trim());
      setContactPhone(digits.slice(0, 11));
      setContactEmail(picked.email.trim());
      setIsModalVisible(true);
    } catch (error: any) {
      dialog.show({
        title: 'Could not open your contacts',
        message: 'Type the contact in instead.',
        tone: 'warn',
        icon: 'people-outline',
      });
    }
  };

  const pickContactFromDevice = async () => {
    if (Platform.OS === 'web') return pickContactFromBrowser();
    try {
      const hasPermission = await requestContactsPermission();
      if (!hasPermission) {
        dialog.show({
          title: 'Contacts access needed',
          message: 'Meridian needs your contacts to pick one from the phone. You can also type one in.',
          tone: 'warn',
          icon: 'people-outline',
        });
        return;
      }

      const result = await Contacts.presentContactPickerAsync();

      if (result && result.id) {
        const contact = await Contacts.getContactByIdAsync(result.id);

        if (contact) {
          const phoneNumber = contact.phoneNumbers?.[0]?.number;

          // Get contact name - try multiple properties
          let name = 'Unknown';
          if (contact.name) {
            name = contact.name;
          } else if (contact.firstName || contact.lastName) {
            const firstName = contact.firstName || '';
            const lastName = contact.lastName || '';
            name = `${firstName} ${lastName}`.trim();
          } else if (contact.middleName) {
            name = contact.middleName;
          }

          if (!phoneNumber) {
            dialog.show({
              title: 'That contact has no phone number',
              message: 'Pick another, or type the number in yourself.',
              tone: 'warn',
              icon: 'call-outline',
            });
            return;
          }

          // Clean phone number
          const cleanedPhone = phoneNumber.replace(/\D/g, '');
          const email = contact.emails?.[0]?.email || '';

          // Validate phone number
          if (cleanedPhone.length < 10) {
            dialog.show({
              title: 'That number does not look right',
              message: 'A Bangladeshi mobile number is 11 digits, starting 01.',
              tone: 'warn',
              icon: 'call-outline',
            });
            return;
          }

          // Validate email
          if (!email || !email.includes('@')) {
            dialog.show({
              title: 'That contact has no email address',
              message: 'Meridian emails your contacts, so it needs one. Pick another, or type it in.',
              tone: 'warn',
              icon: 'mail-outline',
            });
            return;
          }

          await addEmergencyContact(name, cleanedPhone, email);
        }
      }
    } catch (error: any) {
      dialog.show({
        title: 'Could not read that contact',
        message: 'Something went wrong reading it from your phone. Try typing it in.',
        tone: 'danger',
        icon: 'people-outline',
      });
      console.error('Error picking contact:', error);
    }
  };

  const openManualAddModal = () => {
    setContactName('');
    setContactPhone('');
    setContactEmail('');
    setIsModalVisible(true);
  };

  const handleManualAdd = async () => {
    if (!contactName.trim()) {
      dialog.show({
        title: 'Add a name',
        message: 'Who is this person?',
        tone: 'warn',
        icon: 'person-outline',
      });
      return;
    }

    if (!contactPhone.trim()) {
      dialog.show({
        title: 'Add a phone number',
        message: 'So you can call them.',
        tone: 'warn',
        icon: 'call-outline',
      });
      return;
    }

    const phoneDigits = contactPhone.replace(/\D/g, '');

    if (phoneDigits.length !== 11) {
      dialog.show({
        title: 'That number does not look right',
        message: 'A Bangladeshi mobile number is 11 digits, starting 01.',
        tone: 'warn',
        icon: 'call-outline',
      });
      return;
    }

    if (!contactEmail.trim()) {
      dialog.show({
        title: 'Add an email address',
        message: 'This is where Meridian sends their alert, so it is the one field that has to work.',
        tone: 'warn',
        icon: 'mail-outline',
      });
      return;
    }

    if (!contactEmail.includes('@')) {
      dialog.show({
        title: 'That email does not look right',
        message: 'Check it carefully — an alert sent to the wrong address goes nowhere.',
        tone: 'warn',
        icon: 'mail-outline',
      });
      return;
    }

    await addEmergencyContact(contactName.trim(), phoneDigits, contactEmail.trim());
  };

  const addEmergencyContact = async (name: string, phone: string, email: string) => {
    try {
      setIsSaving(true);

      // Check if contact already exists
      const existingContact = contacts.find(c => c.phone === phone);

      if (existingContact) {
        dialog.show({
          title: 'They are already a contact',
          message: 'This number is already on your list.',
          tone: 'warn',
          icon: 'people-outline',
        });
        setIsModalVisible(false);
        return;
      }

      const { error } = await supabase.from('emergency_contacts').insert({
        user_id: user?.id,
        name,
        phone,
        email,
      });

      if (error) throw error;

      setIsModalVisible(false);
      fetchEmergencyContacts();
    } catch (error: any) {
      dialog.show({
        title: 'Could not add that contact',
        message: 'The server did not answer. Your contacts are unchanged.',
        tone: 'danger',
        icon: 'cloud-offline',
      });
      console.error('Error adding emergency contact:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const deleteEmergencyContact = (contact: EmergencyContact) => {
    // Removing a contact can't end their plan: it's theirs, and may also cover
    // their own phone or other people's alerts. So say how they can stop paying.
    // Anyone invited may have subscribed without finishing, so not just "active".
    // Shown too when their SMS state couldn't be loaded, rather than guessing.
    const smsState = smsFor(contact.id)?.status;
    const mayBePaying =
      safetyNet === null ||
      (safetyNet.available && (smsState === 'active' || smsState === 'invited'));
    const stopHint = `STOP ${(safetyNet?.keyword ?? 'meridian').toLowerCase()} to ${safetyNet?.short_code ?? '21213'}`;
    dialog.show({
      title: `Remove ${contact.name}?`,
      // Names the consequence, because this list is what an SOS actually
      // sends to. Somebody removing their last contact should know the
      // button stops reaching anybody.
      message:
        'They will no longer be told when you raise an SOS or go quiet on a journey.' +
        (mayBePaying
          ? ` If they have the SMS plan, removing them won't stop their daily charge. If they no longer need it, ask them to text ${stopHint}.`
          : ''),
      tone: 'danger',
      icon: 'person-remove-outline',
      actions: [
        { label: 'Keep them' },
        {
          label: 'Remove',
          primary: true,
          onPress: async () => {
            try {
              const { error } = await supabase
                .from('emergency_contacts')
                .delete()
                .eq('id', contact.id);

              if (error) throw error;

              fetchEmergencyContacts();
            } catch (error: any) {
              dialog.show({
                title: 'Could not remove them',
                message: 'The server did not answer. They are still on your list.',
                tone: 'danger',
                icon: 'cloud-offline',
              });
              console.error('Error deleting emergency contact:', error);
            }
          },
        },
      ],
    });
  };

  const renderEmptyState = () => (
    <View style={styles.emptyState}>
      <Ionicons name="people-outline" size={80} color={t.textSoft} />
      <Text style={styles.emptyStateTitle}>No Emergency Contacts</Text>
      <Text style={styles.emptyStateText}>
        Add contacts who can be notified in case of an emergency
      </Text>
    </View>
  );

  const renderSmsRow = (item: EmergencyContact) => {
    if (!safetyNet?.available) return null;
    const sms = smsFor(item.id);
    const { short_code: shortCode, keyword } = safetyNet;
    const price = safetyNet.price ?? DEFAULT_PRICE;
    const state = sms?.status ?? 'none';
    const busy = invitingId === item.id;

    if (state === 'active') {
      return (
        <View style={styles.smsRow}>
          <View style={[styles.smsBadge, { backgroundColor: t.okSoft }]}>
            <Ionicons name="chatbubble" size={12} color={t.ok} />
            <Text style={[styles.smsBadgeText, { color: t.ok }]}>SMS alerts on</Text>
          </View>
        </View>
      );
    }

    const waiting = state === 'invited' && sms?.invite_code;
    const steps = waiting ? joinSteps(keyword, shortCode, sms?.invite_code) : [];
    return (
      <View>
        <View style={styles.smsRow}>
          {waiting ? (
            <View style={[styles.smsBadge, { backgroundColor: t.warnSoft }]}>
              <Ionicons name="time-outline" size={12} color={t.warn} />
              <Text style={[styles.smsBadgeText, { color: t.warn }]}>Waiting for them to join</Text>
            </View>
          ) : (
            <Text style={styles.smsHint}>
              {state === 'stopped' ? 'Their SMS alerts are off' : 'No SMS alerts yet'}
            </Text>
          )}
          <TouchableOpacity
            style={styles.smsInvite}
            onPress={() => inviteBySms(item)}
            disabled={busy}
          >
            {busy ? (
              <ActivityIndicator size="small" color={t.brand} />
            ) : (
              <Text style={styles.smsInviteText}>
                {waiting ? 'Resend' : state === 'stopped' ? 'Invite again' : 'Invite by SMS'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
        {steps.length > 0 && (
          <Text style={[styles.smsHint, styles.smsHowTo]}>
            {`They pay ${price}, renewed daily until they text STOP ${keyword.toLowerCase()} to ${shortCode}.\n`}
            {steps.map((step, i) => `${i + 1}. ${step}`).join('\n')}
            {'\nIf their number already has this plan, they only need step 3.'}
          </Text>
        )}
      </View>
    );
  };

  // Wide web: one table row per contact. Name, phone and email are selectable
  // so they can be copied; the SMS column is the same state the cards show.
  const renderContactRow = ({ item }: { item: EmergencyContact }) => {
    const sms = smsFor(item.id);
    const state = sms?.status ?? 'none';
    const available = !!safetyNet?.available;
    const waiting = available && state === 'invited' && !!sms?.invite_code;
    const busy = invitingId === item.id;
    const price = safetyNet?.price ?? DEFAULT_PRICE;
    return (
      <View style={styles.tRowWrap}>
        <View style={styles.tRow}>
          <View style={[styles.tCell, styles.tName]}>
            <View style={styles.tAvatar}>
              <Ionicons name="person" size={16} color={t.onBrand} />
            </View>
            <Text selectable numberOfLines={1} style={styles.tNameText}>{item.name}</Text>
          </View>
          <Text selectable numberOfLines={1} style={[styles.tCell, styles.tPhone, styles.tText]}>
            {item.phone}
          </Text>
          <Text selectable numberOfLines={1} style={[styles.tCell, styles.tEmail, styles.tText]}>
            {item.email}
          </Text>
          <View style={[styles.tCell, styles.tSms]}>
            {!available ? (
              <Text style={styles.smsHint}>Not available</Text>
            ) : state === 'active' ? (
              <View style={[styles.smsBadge, { backgroundColor: t.okSoft }]}>
                <Ionicons name="chatbubble" size={12} color={t.ok} />
                <Text style={[styles.smsBadgeText, { color: t.ok }]}>SMS alerts on</Text>
              </View>
            ) : (
              <>
                {waiting ? (
                  <View style={[styles.smsBadge, { backgroundColor: t.warnSoft }]}>
                    <Ionicons name="time-outline" size={12} color={t.warn} />
                    <Text style={[styles.smsBadgeText, { color: t.warn }]}>Waiting</Text>
                  </View>
                ) : (
                  <Text style={styles.smsHint}>
                    {state === 'stopped' ? 'SMS off' : 'No SMS yet'}
                  </Text>
                )}
                <TouchableOpacity
                  accessibilityLabel={`Invite ${item.name} by SMS`}
                  style={styles.smsInvite}
                  onPress={() => inviteBySms(item)}
                  disabled={busy}
                >
                  {busy ? (
                    <ActivityIndicator size="small" color={t.brand} />
                  ) : (
                    <Text style={styles.smsInviteText}>
                      {waiting ? 'Resend' : state === 'stopped' ? 'Invite again' : 'Invite'}
                    </Text>
                  )}
                </TouchableOpacity>
              </>
            )}
          </View>
          <TouchableOpacity
            accessibilityLabel={`Remove ${item.name}`}
            style={styles.tDelete}
            onPress={() => deleteEmergencyContact(item)}
          >
            <Ionicons name="trash-outline" size={20} color={t.danger} />
          </TouchableOpacity>
        </View>
        {waiting && safetyNet && (
          <Text selectable style={[styles.smsHint, styles.smsHowTo, styles.tHowTo]}>
            {`They pay ${price}, renewed daily until they text STOP ${safetyNet.keyword.toLowerCase()} to ${safetyNet.short_code}.\n`}
            {joinSteps(safetyNet.keyword, safetyNet.short_code, sms?.invite_code)
              .map((step, i) => `${i + 1}. ${step}`)
              .join('\n')}
            {'\nIf their number already has this plan, they only need step 3.'}
          </Text>
        )}
      </View>
    );
  };

  const renderTableHead = () =>
    contacts.length === 0 ? null : (
      <View style={[styles.tRow, styles.tHead]}>
        <Text style={[styles.tCell, styles.tName, styles.tHeadText]}>Name</Text>
        <Text style={[styles.tCell, styles.tPhone, styles.tHeadText]}>Phone</Text>
        <Text style={[styles.tCell, styles.tEmail, styles.tHeadText]}>Email</Text>
        <Text style={[styles.tCell, styles.tSms, styles.tHeadText]}>SMS alerts</Text>
        <View style={styles.tDelete} />
      </View>
    );

  const renderContactItem = ({ item }: { item: EmergencyContact }) => (
    <View style={styles.contactCard}>
      <View style={styles.contactItemRow}>
        <View style={styles.contactAvatar}>
          <Ionicons name="person" size={24} color={t.onBrand} />
        </View>
        <View style={styles.contactInfo}>
          <Text style={styles.contactName}>{item.name}</Text>
          <Text style={styles.contactPhone}>{item.phone}</Text>
          <Text style={styles.contactEmail}>{item.email}</Text>
        </View>
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => deleteEmergencyContact(item)}
        >
          <Ionicons name="trash-outline" size={24} color={t.danger} />
        </TouchableOpacity>
      </View>
      {renderSmsRow(item)}
    </View>
  );

  if (isLoading) {
    return (
      <View style={[styles.loadingContainer, embedded && { backgroundColor: 'transparent' }]}>
        <ActivityIndicator size="large" color={t.brand} />
      </View>
    );
  }

  return (
    <View style={[styles.container, embedded && { backgroundColor: 'transparent' }]}>
      {/* The ambient field, behind everything. `glassSurface` is a
          translucent fill and needs something to be translucent over —
          see the note in theme/surfaces.ts. */}
      {!embedded && <Aurora intensity="ambient" />}
      {/* Header. In the desktop settings pane the pane draws the title. */}
      {!embedded && wide ? (
        <View style={[{ width: '100%', maxWidth: 1120, alignSelf: 'center' }, { paddingHorizontal: space.xl }]}>
          <PageHeader
            section="Profile"
            title="Emergency"
            accent="contacts"
            lede="Who an SOS reaches: by email always, and by SMS once they join the SMS Safety Net."
            onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
            backLabel="Profile"
          />
        </View>
      ) : null}
      {!embedded && !wide && (
        <View style={[styles.header, { paddingTop: insets.top + space.lg }]}>
          <TouchableOpacity accessibilityLabel="Go back"
            style={styles.backButton}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="arrow-back" size={24} color={t.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Emergency Contacts</Text>
          <View style={styles.placeholder} />
        </View>
      )}

      {/* Wide web: the add buttons live in a toolbar above the table, where a
          mouse user looks, not in a bar pinned to the bottom of a monitor. */}
      {wide && (
        <View style={styles.toolbar}>
          <Text style={styles.toolbarText}>
            {contacts.length === 1 ? '1 contact' : `${contacts.length} contacts`} get your SOS.
          </Text>
          {capabilities.deviceContacts && (
            <TouchableOpacity style={styles.toolButton} onPress={pickContactFromDevice}>
              <Ionicons name="people-outline" size={18} color={t.brand} />
              <Text style={styles.toolButtonText}>From contacts</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.toolPrimary} onPress={openManualAddModal}>
            <Ionicons name="add" size={20} color={t.onBrand} />
            <Text style={styles.toolPrimaryText}>Add contact</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Contact List */}
      <FlatList
        data={contacts}
        renderItem={wide ? renderContactRow : renderContactItem}
        ListHeaderComponent={wide ? renderTableHead : undefined}
        keyExtractor={item => item.id}
        contentContainerStyle={[
          styles.listContent,
          wide && styles.listContentWide,
          contacts.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={renderEmptyState}
        // Pull down to refresh: a contact's SMS state changes on *their*
        // phone (they text JOIN), so this screen has to be able to re-ask.
        refreshing={isRefreshing}
        onRefresh={async () => {
          setIsRefreshing(true);
          await fetchEmergencyContacts(false);
          setIsRefreshing(false);
        }}
      />

      {/* Add Buttons.
          `insets.bottom` because this bar is flush with the screen edge and
          the phone's gesture strip lives there: without it the buttons are
          half under the home indicator and the bottom of their labels is
          clipped. The tab bar is not a factor -- this is a pushed screen, and
          the bar slides away on those. */}
      {!wide && (
      <View style={[styles.buttonContainer, { paddingBottom: insets.bottom + space.sm }]}>
        {capabilities.deviceContacts && (
        <TouchableOpacity
          style={styles.addButton}
          onPress={pickContactFromDevice}
        >
          <Ionicons
            name="phone-portrait-outline"
            size={20}
            color={t.onBrand}
          />
          <Text style={styles.addButtonText}>From Contacts</Text>
        </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.addButton, styles.manualButton]}
          onPress={openManualAddModal}
        >
          <Ionicons name="create-outline" size={20} color={t.onBrand} />
          <Text style={styles.addButtonText}>Add Manually</Text>
        </TouchableOpacity>
      </View>
      )}

      {/* Manual Add Modal.
          `avoidKeyboard` because it is a form; not `dismissable`, because a
          stray tap on the scrim would throw away a half-typed contact. */}
      <Sheet
        visible={isModalVisible}
        variant={wide ? 'center' : 'bottom'}
        onClose={() => setIsModalVisible(false)}
        avoidKeyboard
        padding={0}
      >
          <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Add Emergency Contact</Text>
                  <TouchableOpacity onPress={() => setIsModalVisible(false)}>
                    <Ionicons name="close" size={24} color={t.text} />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>Name</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Enter contact name"
                      placeholderTextColor={t.textSoft}
                      value={contactName}
                      onChangeText={setContactName}
                      returnKeyType="next"
                    />
                  </View>

                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>Phone Number</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="01XXXXXXXXX"
                      placeholderTextColor={t.textSoft}
                      value={contactPhone}
                      onChangeText={setContactPhone}
                      keyboardType="phone-pad"
                      maxLength={11}
                      returnKeyType="next"
                    />
                    <Text style={styles.inputHint}>
                      Enter 11-digit Bangladeshi phone number
                    </Text>
                  </View>

                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>Email</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="Enter email address"
                      placeholderTextColor={t.textSoft}
                      value={contactEmail}
                      onChangeText={setContactEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      returnKeyType="done"
                      onSubmitEditing={handleManualAdd}
                    />
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.saveButton,
                      isSaving && styles.saveButtonDisabled,
                    ]}
                    onPress={handleManualAdd}
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <ActivityIndicator color={t.onBrand} />
                    ) : (
                      <Text style={styles.saveButtonText}>Add Contact</Text>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              </View>
          </TouchableWithoutFeedback>
      </Sheet>

      <Dialog {...dialog.props} />
    </View>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: t.bg,
    },
    loadingContainer: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: t.bg,
    },
    header: {
      ...glassBar(t),
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.xl,
      paddingBottom: space.lg,
    },
    backButton: {
      padding: space.sm,
    },
    headerTitle: {
      ...type.heading,
      color: t.text,
    },
    placeholder: {
      width: 40,
    },
    listContent: {
      padding: space.xl,
    },
    listContentWide: {
      width: '100%',
      maxWidth: 1120,
      alignSelf: 'center',
      padding: space.lg,
    },
    toolbar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.md,
      paddingHorizontal: space.xl,
      paddingTop: space.lg,
    },
    toolbarText: { ...type.small, color: t.textSoft, flex: 1 },
    toolButton: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm,
      borderRadius: radius.md,
      borderWidth: 1,
      borderColor: t.brand,
    },
    toolButtonText: { ...type.bodyStrong, color: t.brand },
    toolPrimary: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm + 2,
      borderRadius: radius.md,
      backgroundColor: t.brand,
    },
    toolPrimaryText: { ...type.bodyStrong, color: t.onBrand },
    // Table
    tHead: { borderBottomColor: t.line, borderBottomWidth: 1, paddingVertical: space.sm },
    tHeadText: { ...type.overline, color: t.textFaint, textTransform: 'uppercase' },
    tRowWrap: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: t.line },
    tRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.md, gap: space.md },
    tCell: { minWidth: 0 },
    tName: { flex: 1.2, flexDirection: 'row', alignItems: 'center', gap: space.sm },
    tPhone: { flex: 1 },
    tEmail: { flex: 1.5 },
    tSms: { flex: 1.3, flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
    tText: { ...type.small, color: t.textSoft },
    tNameText: { ...type.bodyStrong, color: t.text, flexShrink: 1 },
    tAvatar: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: t.brand,
      alignItems: 'center',
      justifyContent: 'center',
    },
    tDelete: { width: 36, alignItems: 'center', padding: space.xs },
    tHowTo: { marginBottom: space.md, marginLeft: 38 },
    listContentEmpty: {
      flex: 1,
    },
    emptyState: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: space.xxl,
    },
    emptyStateTitle: {
      ...type.heading,
      color: t.text,
      marginTop: space.xl,
      marginBottom: space.sm,
    },
    emptyStateText: {
      ...type.body,
      color: t.textSoft,
      textAlign: 'center',
    },
    contactCard: {
      ...glassSurface(t),
      padding: space.xl,
      marginBottom: space.lg,
      ...lift(t, 1),
    },
    contactItemRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    // SMS Safety Net row, under each contact.
    smsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: space.md,
      paddingTop: space.md,
      borderTopWidth: 1,
      borderTopColor: t.lineSoft,
      gap: space.sm,
    },
    smsBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      paddingHorizontal: space.sm,
      paddingVertical: 4,
      borderRadius: radius.md,
      flexShrink: 1,
    },
    smsBadgeText: {
      ...type.small,
      fontFamily: fontFamily.bodySemi,
      // Wraps inside the badge instead of running out of it ("Waiting for
      // them to text JOIN 279145" is longer than the space beside Resend).
      flexShrink: 1,
    },
    smsHowTo: { marginTop: space.xs, ...type.caption },
    smsHint: {
      ...type.small,
      color: t.textSoft,
      flexShrink: 1,
    },
    smsInvite: {
      paddingHorizontal: space.md,
      paddingVertical: 6,
      borderRadius: radius.pill,
      borderWidth: 1,
      borderColor: t.brand,
      minWidth: 96,
      alignItems: 'center',
    },
    smsInviteText: {
      ...type.small,
      color: t.brand,
      fontFamily: fontFamily.bodySemi,
    },
    contactAvatar: {
      width: 50,
      height: 50,
      borderRadius: 25,
      backgroundColor: t.brand,
      justifyContent: 'center',
      alignItems: 'center',
    },
    contactInfo: {
      flex: 1,
      marginLeft: space.lg,
    },
    contactName: {
      ...type.bodyStrong,
      color: t.text,
      marginBottom: space.xs,
    },
    contactPhone: {
      ...type.body,
      color: t.textSoft,
      marginBottom: 2,
    },
    contactEmail: {
      ...type.small,
      color: t.textSoft,
    },
    deleteButton: {
      padding: space.sm,
    },
    buttonContainer: {
      ...glassSurface(t),
      flexDirection: 'row',
      paddingHorizontal: space.xl,
      paddingVertical: space.sm,
      borderTopWidth: 1,
      borderTopColor: t.line,
      gap: space.sm,
    },
    addButton: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.brand,
      paddingVertical: space.lg,
      paddingHorizontal: space.sm,
      borderRadius: radius.md,
    },
    manualButton: {
      backgroundColor: t.accent,
    },
    addButtonText: {
      ...type.bodyStrong,
      color: t.onBrand,
      marginLeft: space.sm,
    },
    // `Sheet` owns the scrim, the material and the shape. This is the inset,
    // which it cannot own: the ScrollView inside has to reach the pane's edges
    // or its scroll indicator sits in the middle of the padding.
    modalContent: {
      padding: space.xxl,
      paddingBottom: Platform.OS === 'ios' ? space.xxl : space.huge,
    },
    modalHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: space.xxl,
    },
    modalTitle: {
      ...type.heading,
      color: t.text,
    },
    inputContainer: {
      marginBottom: space.xl,
    },
    inputLabel: {
      ...type.bodyStrong,
      color: t.text,
      marginBottom: space.sm,
    },
    input: {
      ...type.body,
      backgroundColor: t.bg,
      borderWidth: 1,
      borderColor: t.line,
      borderRadius: radius.md,
      padding: space.lg,
      color: t.text,
    },
    inputHint: {
      ...type.small,
      color: t.textSoft,
      marginTop: space.xs,
    },
    saveButton: {
      backgroundColor: t.brand,
      padding: space.xl,
      borderRadius: radius.md,
      alignItems: 'center',
      marginTop: space.lg,
    },
    saveButtonDisabled: {
      opacity: 0.6,
    },
    saveButtonText: {
      ...type.bodyStrong,
      color: t.onBrand,
    },
  });

export default EmergencyContactsScreen;
