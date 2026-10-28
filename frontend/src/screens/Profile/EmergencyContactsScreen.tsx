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
} from 'react-native';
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
import { describeAge, selectIsOffline, useNetworkStore } from '../../features/offline';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { useT } from '../../i18n';
import { loadContacts, type ContactsSource } from '../../features/sos/emergencyContacts';
import { EmergencyContact } from '../../types';
import { ProfileStackParamList } from '../../types';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type EmergencyContactsScreenNavigationProp = NativeStackNavigationProp<
  ProfileStackParamList,
  'EmergencyContacts'
>;

interface Props {
  navigation: EmergencyContactsScreenNavigationProp;
}

const EmergencyContactsScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const { user } = useAuthStore();
  const insets = useSafeAreaInsets();
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  /**
   * Where this list came from. B18.
   *
   * The screen used to show an empty list and a "could not load" dialog when
   * the fetch failed, which is two problems: the dialog is dismissable and the
   * empty list behind it reads as *you have no emergency contacts* -- on the
   * screen whose entire job is to tell you who will be told if something
   * happens. And the list is now also what the SMS fallback texts when there is
   * no network, so it has to survive having none.
   */
  const [source, setSource] = useState<ContactsSource>({ kind: 'live' });
  const isOffline = useNetworkStore(selectIsOffline);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetchEmergencyContacts();
  }, []);

  const dialog = useDialog();

  /**
   * Load the list. B18.
   *
   * Through `loadContacts`, which tries the network and falls back to the copy
   * on this phone. The dialog is now raised only for the case where there is
   * genuinely nothing to show -- a cached list is reported in a line on the
   * screen instead, because an interruptible modal is the wrong shape for a
   * fact that stays true the whole time the screen is open.
   */
  const fetchEmergencyContacts = async () => {
    if (!user?.id) {
      setContacts([]);
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const result = await loadContacts(user.id);
      setContacts(result.contacts);
      setSource(result.source);

      if (result.source.kind === 'unavailable') {
        dialog.show({
          title: tr('contacts.loadFailed'),
          message: tr('contacts.loadFailedDetail'),
          tone: 'danger',
          icon: 'cloud-offline',
        });
      }
    } finally {
      setIsLoading(false);
    }
  };

  const requestContactsPermission = async () => {
    const { status } = await Contacts.requestPermissionsAsync();
    return status === 'granted';
  };

  const pickContactFromDevice = async () => {
    try {
      const hasPermission = await requestContactsPermission();
      if (!hasPermission) {
        dialog.show({
          title: tr('contacts.permissionTitle'),
          message: tr('contacts.permissionMessage'),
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
          let name = tr('contacts.unknownName');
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
              title: tr('contacts.noPhoneTitle'),
              message: tr('contacts.noPhoneMessage'),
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
              title: tr('contacts.badNumberTitle'),
              message: tr('contacts.badNumberMessage'),
              tone: 'warn',
              icon: 'call-outline',
            });
            return;
          }

          // Validate email
          if (!email || !email.includes('@')) {
            dialog.show({
              title: tr('contacts.noEmailTitle'),
              message: tr('contacts.noEmailMessage'),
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
        title: tr('contacts.readFailedTitle'),
        message: tr('contacts.readFailedMessage'),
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
        title: tr('contacts.needNameTitle'),
        message: tr('contacts.needNameMessage'),
        tone: 'warn',
        icon: 'person-outline',
      });
      return;
    }

    if (!contactPhone.trim()) {
      dialog.show({
        title: tr('contacts.needPhoneTitle'),
        message: tr('contacts.needPhoneMessage'),
        tone: 'warn',
        icon: 'call-outline',
      });
      return;
    }

    const phoneDigits = contactPhone.replace(/\D/g, '');

    if (phoneDigits.length !== 11) {
      dialog.show({
        title: tr('contacts.badNumberTitle'),
        message: tr('contacts.badNumberMessage'),
        tone: 'warn',
        icon: 'call-outline',
      });
      return;
    }

    if (!contactEmail.trim()) {
      dialog.show({
        title: tr('contacts.needEmailTitle'),
        message: tr('contacts.needEmailMessage'),
        tone: 'warn',
        icon: 'mail-outline',
      });
      return;
    }

    if (!contactEmail.includes('@')) {
      dialog.show({
        title: tr('contacts.badEmailTitle'),
        message: tr('contacts.badEmailMessage'),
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
          title: tr('contacts.duplicateTitle'),
          message: tr('contacts.duplicateMessage'),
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
        title: tr('contacts.addFailedTitle'),
        message: tr('contacts.addFailedMessage'),
        tone: 'danger',
        icon: 'cloud-offline',
      });
      console.error('Error adding emergency contact:', error);
    } finally {
      setIsSaving(false);
    }
  };

  const deleteEmergencyContact = (contact: EmergencyContact) => {
    dialog.show({
      title: tr('contacts.deleteTitle', { name: contact.name }),
      // Names the consequence, because this list is what an SOS actually
      // sends to. Somebody removing their last contact should know the
      // button stops reaching anybody.
      message: tr('contacts.deleteMessage'),
      tone: 'danger',
      icon: 'person-remove-outline',
      actions: [
        { label: tr('contacts.deleteKeep') },
        {
          label: tr('contacts.deleteGo'),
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
                title: tr('contacts.deleteFailed'),
                message: tr('contacts.deleteFailedDetail'),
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
      <Text style={styles.emptyStateTitle}>{tr('contacts.empty')}</Text>
      <Text style={styles.emptyStateText}>{tr('contacts.emptyHint')}</Text>
    </View>
  );

  const renderContactItem = ({ item }: { item: EmergencyContact }) => (
    <View style={styles.contactItem}>
      <View style={styles.contactAvatar}>
        <Ionicons name="person" size={24} color={t.onBrand} />
      </View>
      {/*
        B19. One node for the three lines, rather than three.

        A screen reader walking this row otherwise stops on the name, then the
        number, then the email as separate elements, and the phone number is
        read digit group by digit group with no indication that it belongs to
        the name two stops back. Grouping them makes the row announce as one
        contact, which is what it is.
      */}
      <View
        style={styles.contactInfo}
        accessible
        accessibilityLabel={`${item.name}. ${item.phone}. ${item.email}`}
      >
        <Text style={styles.contactName}>{item.name}</Text>
        <Text style={styles.contactPhone}>{item.phone}</Text>
        <Text style={styles.contactEmail}>{item.email}</Text>
      </View>
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={() => deleteEmergencyContact(item)}
        accessibilityRole="button"
        // The name is in the label. This renders once per row, so a bare
        // "Delete" would give a reader a column of identical buttons and no way
        // to tell which one removes which person.
        accessibilityLabel={tr('contacts.removeAria', { name: item.name })}
      >
        <Ionicons name="trash-outline" size={24} color={t.dangerInk} />
      </TouchableOpacity>
    </View>
  );

  if (isLoading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={t.brandInk} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* The ambient field, behind everything. `glassSurface` is a
          translucent fill and needs something to be translucent over —
          see the note in theme/surfaces.ts. */}
      <Aurora intensity="ambient" />
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + space.lg }]}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel={tr('common.back')}
        >
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('contacts.title')}</Text>
        <View style={styles.placeholder} />
      </View>

      {/*
        B18. Where this list came from, when it did not come from the server.
        Nothing is drawn in the normal case: a line announcing that data is
        current, on every load, is noise -- and it would be the fourth thing
        competing for the top of this screen.
      */}
      {source.kind === 'cached' ? (
        <View style={styles.sourceNote}>
          <Ionicons name="cloud-offline-outline" size={14} color={t.warnInk} />
          <Text style={styles.sourceNoteText}>
            {tr(isOffline ? 'contacts.showingSavedOffline' : 'contacts.showingSaved', {
              age: describeAge(source.savedAt),
            })}
          </Text>
        </View>
      ) : null}
      {source.kind === 'unavailable' ? (
        <View style={styles.sourceNote}>
          <Ionicons name="alert-circle-outline" size={14} color={t.dangerInk} />
          {/*
            Two sentences, not one. Offline is a cause the person can act on;
            "could not be read" with a live connection is the server's problem
            and a different next move. The second string existed in the
            catalogue from the first slice and nothing had ever shown it.
          */}
          <Text style={[styles.sourceNoteText, { color: t.dangerInk }]}>
            {tr(isOffline ? 'contacts.offlineNoList' : 'contacts.unreadable')}
          </Text>
        </View>
      ) : null}

      {/* Contact List */}
      <FlatList
        data={contacts}
        renderItem={renderContactItem}
        keyExtractor={item => item.id}
        contentContainerStyle={[
          styles.listContent,
          contacts.length === 0 && styles.listContentEmpty,
        ]}
        ListEmptyComponent={renderEmptyState}
      />

      {/* Add Buttons.
          `insets.bottom` because this bar is flush with the screen edge and
          the phone's gesture strip lives there: without it the buttons are
          half under the home indicator and the bottom of their labels is
          clipped. The tab bar is not a factor -- this is a pushed screen, and
          the bar slides away on those. */}
      <View style={[styles.buttonContainer, { paddingBottom: insets.bottom + space.sm }]}>
        <TouchableOpacity
          style={styles.addButton}
          onPress={pickContactFromDevice}
          accessibilityRole="button"
          accessibilityLabel={tr('contacts.addFromPhoneAria')}
          accessibilityHint={tr('contacts.addFromPhoneHint')}
        >
          <Ionicons
            name="phone-portrait-outline"
            size={20}
            color={t.onBrand}
          />
          <Text style={styles.addButtonText}>{tr('contacts.addFromPhone')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.addButton, styles.manualButton]}
          onPress={openManualAddModal}
          accessibilityRole="button"
          accessibilityLabel={tr('contacts.addManuallyAria')}
          accessibilityHint={tr('contacts.addManuallyHint')}
        >
          <Ionicons name="create-outline" size={20} color={t.onBrand} />
          <Text style={styles.addButtonText}>{tr('contacts.addManually')}</Text>
        </TouchableOpacity>
      </View>

      {/* Manual Add Modal.
          `avoidKeyboard` because it is a form; not `dismissable`, because a
          stray tap on the scrim would throw away a half-typed contact. */}
      <Sheet
        visible={isModalVisible}
        variant="bottom"
        onClose={() => setIsModalVisible(false)}
        avoidKeyboard
        padding={0}
      >
          {/*
            Hidden from the reader rather than labelled. It exists to dismiss
            the keyboard on a tap outside the fields, which is a convenience for
            a pointer and meaningless to a screen reader -- and offering it as a
            button would put an unnamed, full-width control in front of the form
            it wraps.
          */}
          <TouchableWithoutFeedback
            onPress={Keyboard.dismiss}
            accessible={false}
            importantForAccessibility="no"
          >
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>{tr('contacts.modalTitle')}</Text>
                  <TouchableOpacity
                    onPress={() => setIsModalVisible(false)}
                    accessibilityRole="button"
                    accessibilityLabel={tr('contacts.modalCloseAria')}
                  >
                    <Ionicons name="close" size={24} color={t.text} />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>{tr('contacts.name')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={tr('contacts.namePlaceholder')}
                      placeholderTextColor={t.textSoft}
                      value={contactName}
                      onChangeText={setContactName}
                    />
                  </View>

                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>{tr('contacts.phone')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="01XXXXXXXXX"
                      placeholderTextColor={t.textSoft}
                      value={contactPhone}
                      onChangeText={setContactPhone}
                      keyboardType="phone-pad"
                      maxLength={11}
                    />
                    <Text style={styles.inputHint}>{tr('contacts.phoneHint')}</Text>
                  </View>

                  <View style={styles.inputContainer}>
                    <Text style={styles.inputLabel}>{tr('contacts.email')}</Text>
                    <TextInput
                      style={styles.input}
                      placeholder={tr('contacts.emailPlaceholder')}
                      placeholderTextColor={t.textSoft}
                      value={contactEmail}
                      onChangeText={setContactEmail}
                      keyboardType="email-address"
                      autoCapitalize="none"
                    />
                  </View>

                  <TouchableOpacity
                    style={[
                      styles.saveButton,
                      isSaving && styles.saveButtonDisabled,
                    ]}
                    onPress={handleManualAdd}
                    disabled={isSaving}
                    accessibilityRole="button"
                    accessibilityLabel={tr('contacts.submit')}
                    accessibilityState={{ disabled: isSaving, busy: isSaving }}
                  >
                    {isSaving ? (
                      <ActivityIndicator color={t.onBrand} />
                    ) : (
                      <Text style={styles.saveButtonText}>{tr('contacts.submit')}</Text>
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
    listContentEmpty: {
      flex: 1,
    },
    // B18. The line that says a list came off the disk rather than the server.
    sourceNote: {
      flexDirection: 'row',
      alignItems: 'center',
      marginHorizontal: space.lg,
      marginBottom: space.sm,
      paddingVertical: space.sm,
      paddingHorizontal: space.md,
      borderRadius: radius.md,
      // `warnSoft`, not `dangerSoft`: a dated list is a degraded state, not an
      // emergency, and red is spent elsewhere in this palette.
      backgroundColor: t.warnSoft,
      gap: space.xs,
    },
    sourceNoteText: {
      ...type.caption,
      color: t.warnInk,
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
    contactItem: {
      ...glassSurface(t),
      flexDirection: 'row',
      alignItems: 'center',
      padding: space.xl,
      marginBottom: space.lg,
      ...lift(t, 1),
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
