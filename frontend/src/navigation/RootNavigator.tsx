import React, { useEffect } from 'react';
import { NavigationContainer, useNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types';
import { useAuthStore } from '../store';

// Import screens (we'll create these next)
import SplashScreen from '../screens/Splash/SplashScreen';
import AuthNavigator from './AuthNavigator';
import MainNavigator from './MainNavigator';
import { linking, takePendingState } from './linking';
import { titleForRoute } from '../platform/web/titles';

const Stack = createNativeStackNavigator<RootStackParamList>();

const RootNavigator: React.FC = () => {
  const { isAuthenticated, isLoading } = useAuthStore();
  const navRef = useNavigationContainerRef();

  // Web: someone who opened a deep link while signed out goes there after login.
  useEffect(() => {
    if (!isAuthenticated || !linking) return;
    const state = takePendingState();
    if (!state) return;
    const id = setTimeout(() => {
      if (navRef.isReady()) navRef.resetRoot(state as any);
    }, 0);
    return () => clearTimeout(id);
  }, [isAuthenticated, navRef]);

  // Web: the tab title follows the focused screen. React Navigation's own
  // `documentTitle` only refreshes when a screen's options change, which is not
  // when the user navigates, so it is switched off and this does the job.
  const syncTitle = () => {
    if (linking && typeof document !== 'undefined') {
      document.title = titleForRoute(navRef.getCurrentRoute()?.name);
    }
  };

  if (isLoading) {
    return <SplashScreen />;
  }

  return (
    <NavigationContainer
      ref={navRef}
      linking={linking}
      documentTitle={linking ? { enabled: false } : undefined}
      onReady={syncTitle}
      onStateChange={syncTitle}
    >
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
        }}
      >
        {!isAuthenticated ? (
          <Stack.Screen name="Auth" component={AuthNavigator} />
        ) : (
          <Stack.Screen name="Main" component={MainNavigator} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
};

export default RootNavigator;
