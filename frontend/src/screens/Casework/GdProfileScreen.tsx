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
import { useIsWide } from '../../platform';
import { PageHeader } from '../../components/web/PageHeader';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Dialog from '../../components/Dialog';
import { useDialog } from '../../components/useDialog';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { glassSurface } from '../../theme/surfaces';
import { Aurora } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import caseworkService, { GdProfile } from '../../services/casework.service';

interface Props {
  navigation: any;
}

const FIELDS: Array<{
  key: keyof GdProfile;
  bangla: string;
  english: string;
  placeholder: string;
  multiline?: boolean;
}> = [
  {
    key: 'full_name',
    bangla: 'নাম',
    english: 'Your full name, as you will sign it',
    placeholder: 'আবেদনে ও স্বাক্ষরে যে নাম থাকবে',
  },
  {
    key: 'phone',
    bangla: 'মোবাইল',
    english: 'Mobile number',
    placeholder: '০১XXXXXXXXX',
  },
  {
    key: 'gd_nid',
    bangla: 'জাতীয় পরিচয় পত্র নং',
    english: 'National ID number',
    placeholder: '১০, ১৩ বা ১৭ সংখ্যা',
  },
  {
    key: 'gd_father_name',
    bangla: 'পিতার নাম',
    english: "Father's name",
    placeholder: 'ফরমে যেভাবে লিখবেন',
  },
  {
    key: 'gd_mother_name',
    bangla: 'মাতার নাম',
    english: "Mother's name",
    placeholder: 'ফরমে যেভাবে লিখবেন',
  },
  {
    key: 'gd_permanent_address',
    bangla: 'ঠিকানা (স্থায়ী)',
    english: 'Permanent address',
    placeholder: 'গ্রাম/মহল্লা, ডাকঘর, উপজেলা, জেলা',
    multiline: true,
  },
  {
    key: 'gd_present_address',
    bangla: 'ঠিকানা (বর্তমান)',
    english: 'Present address',
    placeholder: 'বাসা/রোড, এলাকা, থানা, জেলা',
    multiline: true,
  },
];

const GdProfileScreen: React.FC<Props> = ({ navigation }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  // Web wide: keep the text to a readable column instead of the window width.
  const wide = useIsWide();
  const bodyWidth = wide ? ({ width: '100%', maxWidth: 760, alignSelf: 'center' } as const) : undefined;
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
          title: 'Could not load your details',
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
        title: 'Could not save your details',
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
        <ActivityIndicator size="large" color={t.brand} />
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
      {wide ? null : (
        <View style={[styles.header, { paddingTop: insets.top + space.sm }, bodyWidth]}>
          <TouchableOpacity accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={styles.back}>
            <Ionicons name="arrow-back" size={24} color={t.text} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>GD details</Text>
          <View style={styles.back} />
        </View>
      )}

      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + space.xxl }, bodyWidth]}
        keyboardShouldPersistTaps="handled"
      >
        {wide ? (
          <PageHeader
            section="Reports"
            title="GD"
            accent="details"
            lede="Your name, address and contact as they appear on a General Diary. Saved once, used on every draft."
            onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
          />
        ) : null}
        <Text style={styles.intro}>
          The official General Diary form asks for these above your statement.
          You type them once and every GD you generate uses them.
        </Text>

        {FIELDS.map(field => (
          <View key={field.key as string} style={styles.field}>
            <Text style={styles.labelBn}>{field.bangla}</Text>
            <Text style={styles.labelEn}>{field.english}</Text>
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

        <Text style={styles.note}>
          These stay on your account and are only used to fill the form. They are
          never sent to the AI that writes your statement.
        </Text>

        <TouchableOpacity
          style={[styles.save, saving && styles.saveDisabled]}
          onPress={save}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator color={t.onBrand} />
          ) : (
            <Text style={styles.saveText}>Save</Text>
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
