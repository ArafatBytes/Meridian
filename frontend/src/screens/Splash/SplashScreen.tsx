import React, { useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { MeridianMark } from '../../components/MeridianMark';
import { Aurora } from '../../components/motion';
import { useAuthStore } from '../../store';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { fontFamily, space } from '../../theme/type';

const webStyles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});

const SplashScreen: React.FC = () => {
  const { t, type } = useTheme();
  const styles = useStyles(makeStyles);
  const { initialize } = useAuthStore();

  useEffect(() => {
    initialize();
  }, [initialize]);

  // Web: the Aurora field and the brand mark, in the theme's own colours, so the
  // first thing a visitor sees is the app and not a flat blue screen.
  if (Platform.OS === 'web') {
    return (
      <Aurora intensity="vivid" style={{ flex: 1 }}>
        <View style={webStyles.center}>
          <MeridianMark size={64} radius={20} />
          <Text style={[type.title, { color: t.text, marginTop: space.lg }]}>Meridian</Text>
          <Text style={[type.body, { color: t.textSoft, marginTop: space.xs }]}>
            Your safety companion
          </Text>
          <ActivityIndicator size="small" color={t.brand} style={{ marginTop: space.xl }} />
        </View>
      </Aurora>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Meridian</Text>
      <Text style={styles.subtitle}>Your Safety Companion</Text>
      <ActivityIndicator
        size="large"
        color={t.brand}
        style={styles.loader}
      />
    </View>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      alignItems: 'center',
      backgroundColor: t.brand,
    },
    title: {
      fontFamily: fontFamily.display,
      fontSize: 42,
      color: t.onBrand,
      marginBottom: space.sm,
    },
    subtitle: {
      fontFamily: fontFamily.body,
      fontSize: 18,
      color: t.onBrand,
      marginBottom: space.xxl,
    },
    loader: {
      marginTop: space.xl,
    },
  });

export default SplashScreen;
