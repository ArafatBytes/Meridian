import { supabase } from '../lib/supabase';
import * as SecureStore from 'expo-secure-store';
import { STORAGE_KEYS } from '../constants';
import {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  User,
  AuthTokens,
} from '../types';
import { currentLanguage, translate, type StringKey } from '../i18n';

/**
 * The language, read per call.
 *
 * A service is not a component, so there is no hook here -- the same position
 * `smsFallback` and `dictate` are in. Reading the language inside each call
 * rather than once at module scope is what makes a switch take effect without
 * a reload.
 */
const tr = (key: StringKey, values?: Record<string, string | number>) =>
  translate(currentLanguage(), key, values);


class AuthService {
  async login(credentials: LoginRequest): Promise<AuthResponse> {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: credentials.email,
        password: credentials.password,
      });

      if (error) {
        throw new Error(error.message);
      }

      if (!data.user || !data.session) {
        throw new Error(tr('err.loginFailed'));
      }

      // Get user profile from profiles table
      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .maybeSingle(); // Use maybeSingle() instead of single() to handle no rows

      if (profileError) {
        console.error('Profile fetch error:', profileError);
      }

      // If profile doesn't exist, create it
      if (!profile) {
        console.log('Profile not found, creating one...');
        const { error: createError } = await supabase.from('profiles').insert({
          id: data.user.id,
          email: data.user.email!,
          name: data.user.user_metadata?.name || data.user.email!.split('@')[0],
          phone: data.user.user_metadata?.phone || null,
          avatar_url: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

        if (createError) {
          console.error('Failed to create profile:', createError);
        }
      }

      const authResponse: AuthResponse = {
        user: {
          id: data.user.id,
          email: data.user.email!,
          name:
            profile?.name ||
            data.user.user_metadata?.name ||
            data.user.email!.split('@')[0],
          phone: profile?.phone || data.user.user_metadata?.phone || null,
          avatar_url: profile?.avatar_url || null,
          createdAt: data.user.created_at,
          updatedAt: data.user.updated_at || data.user.created_at,
        },
        tokens: {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
        },
      };

      await this.saveAuthData(authResponse);
      return authResponse;
    } catch (error: any) {
      throw new Error(error.message || tr('err.loginFailed'));
    }
  }

  async register(data: RegisterRequest): Promise<AuthResponse> {
    try {
      // Sign up with Supabase Auth
      const { data: authData, error: signUpError } = await supabase.auth.signUp(
        {
          email: data.email,
          password: data.password,
          options: {
            data: {
              name: data.name,
              phone: data.phone,
            },
          },
        },
      );

      if (signUpError) {
        throw new Error(signUpError.message);
      }

      if (!authData.user || !authData.session) {
        throw new Error(tr('err.registerFailed'));
      }

      // Create profile in profiles table (use upsert to handle existing profiles)
      const { error: profileError } = await supabase.from('profiles').upsert(
        {
          id: authData.user.id,
          email: data.email,
          name: data.name,
          phone: data.phone,
          avatar_url: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: 'id',
        },
      );

      if (profileError) {
        console.error('Profile creation error:', profileError);
        // Don't throw error, continue with registration
      }

      const authResponse: AuthResponse = {
        user: {
          id: authData.user.id,
          email: authData.user.email!,
          name: data.name,
          phone: data.phone,
          avatar_url: null,
          createdAt: authData.user.created_at,
          updatedAt: authData.user.updated_at || authData.user.created_at,
        },
        tokens: {
          accessToken: authData.session.access_token,
          refreshToken: authData.session.refresh_token,
        },
      };

      await this.saveAuthData(authResponse);
      return authResponse;
    } catch (error: any) {
      throw new Error(error.message || tr('err.registerFailed'));
    }
  }

  async logout(): Promise<void> {
    try {
      await supabase.auth.signOut();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      await this.clearAuthData();
    }
  }

  async getCurrentUser(): Promise<User | null> {
    try {
      // First try to get from SecureStore cache
      const userData = await SecureStore.getItemAsync(STORAGE_KEYS.USER_DATA);
      if (userData) {
        return JSON.parse(userData);
      }

      // If not in cache, get from Supabase
      const {
        data: { user },
        error,
      } = await supabase.auth.getUser();
      if (error || !user) {
        return null;
      }

      // Get profile data
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single();

      const userData2: User = {
        id: user.id,
        email: user.email!,
        name: profile?.name || user.email!.split('@')[0],
        phone: profile?.phone || null,
        avatar_url: profile?.avatar_url || null,
        createdAt: user.created_at,
        updatedAt: user.updated_at || user.created_at,
      };

      // Cache it
      await SecureStore.setItemAsync(
        STORAGE_KEYS.USER_DATA,
        JSON.stringify(userData2),
      );

      return userData2;
    } catch (error) {
      console.error('Error getting current user:', error);
      return null;
    }
  }

  /**
   * The current Supabase access token, or null.
   *
   * **Always ask Supabase. Never cache this.** It used to read a SecureStore copy
   * first and return it without checking expiry, and Supabase access tokens last
   * one hour -- so every authenticated backend call started failing an hour after
   * sign-in while the app still believed it was signed in. The symptom on
   * 2026-10-08 was `POST /ingestion/run` returning 401 with "No refresh token" in
   * the app log; SOS was failing the same way and nobody had noticed, because the
   * walkthrough is normally run just after signing in.
   *
   * `getSession()` is the right call: the client is created with
   * `autoRefreshToken: true` (see lib/supabase.ts), so it refreshes a token that
   * is expired or close to it and hands back a valid one. That is the whole fix --
   * the valid token was always there, we were reading a dead copy of it.
   */
  async getAuthToken(): Promise<string | null> {
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        console.warn('getAuthToken: session lookup failed:', error.message);
        return null;
      }

      return session?.access_token ?? null;
    } catch (error) {
      console.error('Error getting auth token:', error);
      return null;
    }
  }

  async isAuthenticated(): Promise<boolean> {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return !!session;
    } catch (error) {
      return false;
    }
  }

  async getSession() {
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.getSession();
      if (error) throw error;
      return session;
    } catch (error) {
      console.error('Error getting session:', error);
      return null;
    }
  }

  // NOTE: the two token entries written here are **not** authoritative any more
  // and nothing reads them for authorization -- `getAuthToken()` asks Supabase,
  // which owns the session and refreshes it. They are kept only so that
  // `clearAuthData()` still has something to clear on older installs. Do not
  // reintroduce a read path against them; that was the 2026-10-08 401 bug.
  private async saveAuthData(authResponse: AuthResponse): Promise<void> {
    const { user, tokens } = authResponse;

    await SecureStore.setItemAsync(STORAGE_KEYS.AUTH_TOKEN, tokens.accessToken);
    await SecureStore.setItemAsync(
      STORAGE_KEYS.REFRESH_TOKEN,
      tokens.refreshToken,
    );
    await SecureStore.setItemAsync(
      STORAGE_KEYS.USER_DATA,
      JSON.stringify(user),
    );
  }

  private async clearAuthData(): Promise<void> {
    await SecureStore.deleteItemAsync(STORAGE_KEYS.AUTH_TOKEN);
    await SecureStore.deleteItemAsync(STORAGE_KEYS.REFRESH_TOKEN);
    await SecureStore.deleteItemAsync(STORAGE_KEYS.USER_DATA);
  }

  async refreshToken(): Promise<AuthTokens | null> {
    try {
      const {
        data: { session },
        error,
      } = await supabase.auth.refreshSession();

      if (error || !session) {
        throw new Error(tr('err.sessionExpired'));
      }

      const tokens: AuthTokens = {
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
      };

      await SecureStore.setItemAsync(
        STORAGE_KEYS.AUTH_TOKEN,
        tokens.accessToken,
      );
      await SecureStore.setItemAsync(
        STORAGE_KEYS.REFRESH_TOKEN,
        tokens.refreshToken,
      );

      return tokens;
    } catch (error) {
      await this.clearAuthData();
      throw error;
    }
  }
}

export default new AuthService();
