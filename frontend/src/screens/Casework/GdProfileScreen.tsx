/**
 * The five fields the official GD form asks for and we have never stored.
 *
 * Typed once, reused for every General Diary. Nothing here is validated against
 * anything — an NID is not checked against the Election Commission, because we
 * have no access and no business checking. The person signs the form; the
 * details are theirs to get right.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Dialog from '../../components/Dialog';
import { useDialog } from '../../components/useDialog';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { useT, type StringKey } from '../../i18n';
import { glassSurface } from '../../theme/surfaces';
import { Aurora } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import caseworkService, { GdProfile } from '../../services/casework.service';

interface Props {
  navigation: any;
}

/**
 * The identity block, as the official form asks for it.
 *
 * `bangla` and `placeholder` stay literal and are **not** translated. They are
 * the form's own wording — including its Bengali numerals in the two numeric
 * placeholders — and a person filling this in is copying it onto a government
 * document, so matching the paper beats matching the rest of the app. Only
 * `label`, the line of explanation under each field, goes through the
 * catalogue.
 */
const FIELDS: Array<{
  key: keyof GdProfile;
  bangla: string;
  label: StringKey;
  placeholder: string;
  multiline?: boolean;
}> = [
  {
    key: 'full_name',
    bangla: 'নাম',
    label: 'gdProfile.fullName',
    placeholder: 'আবেদনে ও স্বাক্ষরে যে নাম থাকবে',
  },
  {
    key: 'phone',
    bangla: 'মোবাইল',
    label: 'gdProfile.phone',
    placeholder: '০১XXXXXXXXX',
  },
  {
    key: 'gd_nid',
    bangla: 'জাতীয় পরিচয় পত্র নং',
    label: 'gdProfile.nid',
    placeholder: '১০, ১৩ বা ১৭ সংখ্যা',
  },
  {
    key: 'gd_father_name',
    bangla: 'পিতার নাম',
    label: 'gdProfile.fatherName',
    placeholder: 'ফরমে যেভাবে লিখবেন',
  },
  {
    key: 'gd_mother_name',
    bangla: 'মাতার নাম',
    label: 'gdProfile.motherName',
    placeholder: 'ফরমে যেভাবে লিখবেন',
  },
  {
    key: 'gd_permanent_address',
    bangla: 'ঠিকানা (স্থায়ী)',
    label: 'gdProfile.permanentAddress',
    placeholder: 'গ্রাম/মহল্লা, ডাকঘর, উপজেলা, জেলা',
    multiline: true,
  },
  {
    key: 'gd_present_address',
    bangla: 'ঠিকানা (বর্তমান)',
    label: 'gdProfile.presentAddress',
    placeholder: 'বাসা/রোড, এলাকা, থানা, জেলা',
    multiline: true,
  },
];

const GdProfileScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const [profile, setProfile] = useState<Partial<GdProfile>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const { show: showDialog, props: dialogProps } = useDialog();

  useEffect(() => {
    caseworkService
      .getProfile()
      .then(setProfile)
      .catch((error: Error) =>
        showDialog({
          title: tr('gdProfile.loadFailed'),
          message: error.message,
          tone: 'danger',
          icon: 'cloud-offline',
        }),
      )
      .finally(() => setLoading(false));
  }, [showDialog]);

  const save = async () => {
    setSaving(true);
    try {
      await caseworkService.saveProfile(profile);
      navigation.goBack();
    } catch (error: any) {
      showDialog({
        title: tr('gdProfile.saveFailed'),
        message: error.message,
        tone: 'danger',
        icon: 'cloud-offline',
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centre}>
        <ActivityIndicator size="large" color={t.brandInk} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* The ambient field, behind everything. `glassSurface` is a translucent
          fill and needs something to be translucent over — see the note in
          theme/surfaces.ts. */}
      <Aurora intensity="ambient" />
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.back}
          accessibilityRole="button"
          accessibilityLabel={tr('common.back')}
        >
          <Ionicons name="arrow-back" size={24} color={t.text} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tr('gdProfile.title')}</Text>
        <View style={styles.back} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xxl }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.intro}>{tr('gdProfile.intro')}</Text>

        {FIELDS.map(field => (
          <View key={field.key as string} style={styles.field}>
            <Text style={styles.labelBn}>{field.bangla}</Text>
            <Text style={styles.labelEn}>{tr(field.label)}</Text>
            <TextInput
              style={[styles.input, field.multiline && styles.inputMultiline]}
              value={(profile[field.key] as string) ?? ''}
              onChangeText={value => setProfile(p => ({ ...p, [field.key]: value }))}
              placeholder={field.placeholder}
              placeholderTextColor={t.textFaint}
              multiline={field.multiline}
              keyboardType={
                field.key === 'gd_nid' || field.key === 'phone'
                  ? 'number-pad'
                  : 'default'
              }
            />
          </View>
        ))}

        <Text style={styles.note}>{tr('gdProfile.note')}</Text>

        <TouchableOpacity
          style={[styles.save, saving && styles.saveDisabled]}
          onPress={save}
          disabled={saving}
          accessibilityRole="button"
          accessibilityLabel={tr('gdProfile.saveAria')}
          accessibilityState={{ disabled: saving, busy: saving }}
        >
          {saving ? (
            <ActivityIndicator color={t.onBrand} />
          ) : (
            <Text style={styles.saveText}>{tr('common.save')}</Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      <Dialog {...dialogProps} />
    </KeyboardAvoidingView>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    centre: {
      flex: 1,
      backgroundColor: t.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.lg,
      paddingBottom: space.sm,
    },
    back: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
    headerTitle: {      ...type.bodyStrong, color: t.text,},
    body: { paddingHorizontal: space.lg },
    intro: {
      ...type.small,
      color: t.textSoft,
      marginBottom: space.xl,
    },
    field: { marginBottom: space.lg },
    labelBn: {      ...type.bodyStrong, color: t.text,},
    labelEn: {
      ...type.caption,
      color: t.textFaint,
      marginTop: 2,
      marginBottom: space.xs,
    },
    input: {
      ...glassSurface(t),
      ...type.body,
      paddingHorizontal: space.lg,
      paddingVertical: space.sm + 2,
      color: t.text,
    },
    inputMultiline: { minHeight: 76, textAlignVertical: 'top' },
    note: {
      ...type.caption,
      color: t.textFaint,
      marginTop: space.sm,
      marginBottom: space.xl,
    },
    save: {
      backgroundColor: t.brand,
      borderRadius: radius.md,
      paddingVertical: space.lg,
      alignItems: 'center',
    },
    saveDisabled: { opacity: 0.6 },
    saveText: {      ...type.bodyStrong, color: t.onBrand,},
  });

export default GdProfileScreen;
