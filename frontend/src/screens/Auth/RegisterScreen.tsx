/**
 * Register. Same material and motion as Login, five fields instead of two.
 *
 * ## The validation rules are unchanged, including the Bangladesh one
 *
 * `^01[3-9]\d{8}$` — eleven digits, `01`, then an operator digit 3–9. That is
 * the real shape of a Bangladeshi mobile number and it is the right strictness
 * for this app: the number is what an emergency contact is reached on, so a
 * typo here is a failed SOS later. The field's `maxLength={11}` and
 * `keyboardType="phone-pad"` are kept for the same reason.
 *
 * The one thing added is a hint under the label, because a rule the user cannot
 * see is a rule they can only discover by failing it.
 *
 * ## All five errors land at once
 *
 * `validateForm` fills one `errors` object and sets it in a single update, so
 * submitting an empty form marks every field rather than walking the user
 * through them one at a time. That is why `Field` reserves space for its error
 * row — without it, five messages appearing together would shunt the whole form
 * down the screen as the user reads it.
 */

import React, { useState, useRef } from 'react';
import { Text, StyleSheet, Pressable, type TextInput } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { AuthStackParamList } from '../../types';
import { useAuthStore } from '../../store';
import { useTheme } from '../../theme/ThemeProvider';
import { onGradient } from '../../theme/type';
import { Pressable3D } from '../../components/motion';
import { Field } from '../../components/Field';
import LoadingScreen from './LoadingScreen';
import AuthShell, { webInput } from './AuthShell';

// @ts-ignore - generated types fight `style` in this RN version
const Grad = LinearGradient as any;

type RegisterScreenNavigationProp = NativeStackNavigationProp<
  AuthStackParamList,
  'Register'
>;

interface Props {
  navigation: RegisterScreenNavigationProp;
}

const RegisterScreen: React.FC<Props> = ({ navigation }) => {
  const { t, g, type, space, radius } = useTheme();
  const [formData, setFormData] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showLoading, setShowLoading] = useState(false);
  const isLoadingRef = useRef(false);
  // Enter moves to the next field on web.
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const { registerWithoutAuth, setAuthenticated, error } = useAuthStore();

  const validateForm = (): boolean => {
    const newErrors: Record<string, string> = {};

    if (!formData.fullName.trim()) {
      newErrors.fullName = 'Full name is required';
    }

    if (!formData.email.trim()) {
      newErrors.email = 'Email is required';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) {
      newErrors.email = 'Invalid email format';
    }

    if (!formData.phone.trim()) {
      newErrors.phone = 'Phone number is required';
    } else if (!/^01[3-9]\d{8}$/.test(formData.phone)) {
      newErrors.phone = 'Invalid Bangladesh phone number';
    }

    if (!formData.password) {
      newErrors.password = 'Password is required';
    } else if (formData.password.length < 8) {
      newErrors.password = 'Password must be at least 8 characters';
    }

    if (formData.password !== formData.confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleRegister = async () => {
    if (!validateForm()) {
      return;
    }

    // Prevent multiple clicks
    if (isLoadingRef.current) return;

    // Show loading screen immediately
    isLoadingRef.current = true;
    setShowLoading(true);

    // Use requestAnimationFrame to ensure state updates before async operation
    requestAnimationFrame(async () => {
      try {
        // Small delay to ensure render
        await new Promise(resolve => setTimeout(resolve, 100));

        // Perform registration without setting auth state
        const user = await registerWithoutAuth({
          name: formData.fullName,
          email: formData.email,
          phone: formData.phone,
          password: formData.password,
        });

        // Keep loading screen visible for 2 seconds
        await new Promise(resolve => setTimeout(resolve, 2000));

        // Now set authenticated state to trigger navigation
        setAuthenticated(user);
      } catch {
        // Hide loading screen on error
        isLoadingRef.current = false;
        setShowLoading(false);
        // Error handled by store
      }
    });
  };

  const updateField = (field: string, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setErrors(prev => ({ ...prev, [field]: '' }));
  };

  // Show loading screen - use ref to ensure it stays true
  if (showLoading || isLoadingRef.current) {
    return <LoadingScreen />;
  }

  return (
    <AuthShell
      title="Create account"
      subtitle="Sign up to get started"
      footer={
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="link"
          style={styles.secondary}
        >
          <Text style={[type.small, { color: t.textSoft }]}>
            Already have an account?{' '}
            <Text style={[type.bodyStrong, { color: t.brand }]}>Log in</Text>
          </Text>
        </Pressable>
      }
    >
      <Field
        label="Full name"
        placeholder="Your full name"
        value={formData.fullName}
        onChangeText={text => updateField('fullName', text)}
        error={errors.fullName}
        autoCapitalize="words"
        {...webInput({ autoComplete: "name", textContentType: "name", returnKeyType: "next", onSubmitEditing: () => emailRef.current?.focus(), blurOnSubmit: false } as const)}
      />

      <Field
        ref={emailRef}
        label="Email"
        placeholder="you@example.com"
        value={formData.email}
        onChangeText={text => updateField('email', text)}
        error={errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        {...webInput({ autoComplete: "email", textContentType: "username", returnKeyType: "next", onSubmitEditing: () => phoneRef.current?.focus(), blurOnSubmit: false } as const)}
      />

      <Field
        ref={phoneRef}
        // The format is stated up front rather than enforced silently.
        label="Phone number"
        placeholder="01XXXXXXXXX"
        value={formData.phone}
        onChangeText={text => updateField('phone', text)}
        error={errors.phone}
        keyboardType="phone-pad"
        {...webInput({ autoComplete: "tel", textContentType: "telephoneNumber", returnKeyType: "next", onSubmitEditing: () => passwordRef.current?.focus(), blurOnSubmit: false } as const)}
        maxLength={11}
      />

      <Field
        ref={passwordRef}
        label="Password"
        placeholder="At least 8 characters"
        value={formData.password}
        onChangeText={text => updateField('password', text)}
        error={errors.password}
        secure
        autoCapitalize="none"
        {...webInput({ autoComplete: "new-password", textContentType: "newPassword", returnKeyType: "next", onSubmitEditing: () => confirmRef.current?.focus(), blurOnSubmit: false } as const)}
      />

      <Field
        ref={confirmRef}
        label="Confirm password"
        placeholder="Type it again"
        value={formData.confirmPassword}
        onChangeText={text => updateField('confirmPassword', text)}
        error={errors.confirmPassword}
        secure
        autoCapitalize="none"
        {...webInput({ autoComplete: "new-password", textContentType: "newPassword", returnKeyType: "go", onSubmitEditing: handleRegister } as const)}
      />

      {error ? (
        <Text
          style={[type.small, styles.serverError, { color: t.danger, marginBottom: space.md }]}
        >
          {error}
        </Text>
      ) : null}

      <Pressable3D onPress={handleRegister} tilt={3} accessibilityLabel="Create account">
        <Grad
          colors={g.aurora}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.button, { borderRadius: radius.md, padding: space.md }]}
        >
          <Text style={[type.bodyStrong, onGradient, styles.buttonText]}>Create account</Text>
        </Grad>
      </Pressable3D>
    </AuthShell>
  );
};

const styles = StyleSheet.create({
  serverError: { textAlign: 'center' },
  button: { alignItems: 'center' },
  buttonText: { color: '#FFFFFF' },
  secondary: { alignItems: 'center' },
});

export default RegisterScreen;
