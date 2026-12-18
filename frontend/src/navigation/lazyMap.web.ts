// Web only: the map stack (Leaflet) loads when the Map tab is first opened.
import { lazyComponent } from './lazyComponent.web';

export const MapNavigator = lazyComponent(() => import('./MapNavigator'));
