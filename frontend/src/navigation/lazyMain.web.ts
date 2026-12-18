// Web only: load the signed-in app on demand so the login screen does not pay for it.
import { lazyComponent } from './lazyComponent.web';

export const MainNavigator = lazyComponent(() => import('./MainNavigator'));

// Fetch the signed-in app's chunk once the login screen has settled, so signing
// in does not wait on the network. Only runs in a browser, after a quiet moment.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const warm = () => setTimeout(() => void import('./MainNavigator').catch(() => {}), 4000);
  if (document.readyState === 'complete') warm();
  else window.addEventListener('load', warm, { once: true });
}
