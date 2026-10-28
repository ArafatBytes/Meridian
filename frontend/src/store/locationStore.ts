import { create } from 'zustand';
import { LocationData } from '../types';
import { LocationService } from '../services';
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


interface LocationState {
  currentLocation: LocationData | null;
  isTracking: boolean;
  isLoading: boolean;
  error: string | null;

  // Actions
  setCurrentLocation: (location: LocationData) => void;
  setTracking: (isTracking: boolean) => void;
  setLoading: (isLoading: boolean) => void;
  setError: (error: string | null) => void;
  getCurrentLocation: () => Promise<void>;
  startTracking: (onUpdate: (location: LocationData) => void) => Promise<void>;
  stopTracking: () => void;
  clearError: () => void;
}

export const useLocationStore = create<LocationState>(set => ({
  currentLocation: null,
  isTracking: false,
  isLoading: false,
  error: null,

  setCurrentLocation: location => set({ currentLocation: location }),

  setTracking: isTracking => set({ isTracking }),

  setLoading: isLoading => set({ isLoading }),

  setError: error => set({ error }),

  clearError: () => set({ error: null }),

  getCurrentLocation: async () => {
    try {
      set({ isLoading: true, error: null });
      const hasPermission = await LocationService.requestPermission();

      if (!hasPermission) {
        throw new Error(tr('err.locationDenied'));
      }

      const location = await LocationService.getCurrentLocation();
      set({
        currentLocation: location,
        isLoading: false,
      });
    } catch (error: any) {
      set({
        error: error.message || tr('err.locationGet'),
        isLoading: false,
      });
      throw error;
    }
  },

  startTracking: async onUpdate => {
    try {
      const hasPermission = await LocationService.requestPermission();

      if (!hasPermission) {
        throw new Error(tr('err.locationDenied'));
      }

      LocationService.watchPosition(
        location => {
          set({ currentLocation: location });
          onUpdate(location);
        },
        error => {
          set({ error: error.message });
        },
      );

      set({ isTracking: true });
    } catch (error: any) {
      set({
        error: error.message || tr('err.locationTrack'),
        isTracking: false,
      });
      throw error;
    }
  },

  stopTracking: () => {
    LocationService.stopWatching();
    set({ isTracking: false });
  },
}));
