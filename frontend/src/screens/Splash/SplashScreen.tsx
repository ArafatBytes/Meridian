import React, { useEffect } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useAuthStore } from '../../store';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { useT } from '../../i18n';
import { fontFamily, space } from '../../theme/type';

const SplashScreen: React.FC = () => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  const { initialize } = useAuthStore();

  useEffect(() => {
    initialize();
  }, [initialize]);

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Meridian</Text>
      <Text style={styles.subtitle}>{tr('splash.tagline')}</Text>
      {/*
        `onBrand`, not `brand`. The container below is filled with `t.brand`, so
        a spinner in `t.brand` was the same colour as the thing behind it — the
        splash screen has been showing an invisible loading indicator. Found by
        B19's contrast pass; the title and subtitle on this screen already use
        `onBrand` for exactly this reason.
      */}
      <ActivityIndicator size="large" color={t.onBrand} style={styles.loader} />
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
