/**
 * Web map: a Leaflet implementation of the part of the `react-native-maps` API
 * that Meridian uses (`MapView`, `Marker`, `Circle`, `Polyline`, `Polygon`).
 *
 * Why shim the API instead of writing a second map screen: the map screen is
 * 3,500 lines of search, routing, risk layers and navigation. Giving it a
 * drop-in `MapView` keeps one copy of all of it.
 *
 * Custom marker bodies (`<Marker><View/></Marker>`) are real React trees,
 * rendered with a portal into a Leaflet `divIcon`, so the existing marker
 * components draw themselves on the web unchanged.
 *
 * Tiles: CARTO light/dark basemaps on OpenStreetMap data. No API key.
 */
import React, {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
// react-dom ships no types in this project; the web build always has it.
// @ts-ignore
import { createPortal } from 'react-dom';
import { StyleProp, View, ViewStyle } from 'react-native';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const PROVIDER_GOOGLE = 'google';
export const PROVIDER_DEFAULT = null;

type LatLng = { latitude: number; longitude: number };
type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };

// CARTO's keyless basemaps (light_all / dark_all) now answer every tile with an
// "API KEY REQUIRED" watermark, so the default is the OpenStreetMap standard
// layer. Dark mode darkens those tiles with a CSS filter (see EXTRA_CSS). If a
// CARTO key or another provider is set up later, point EXPO_PUBLIC_MAP_TILES_*
// at it and the filter is skipped for the dark URL.
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILES = {
  light: process.env.EXPO_PUBLIC_MAP_TILES_LIGHT || OSM,
  dark: process.env.EXPO_PUBLIC_MAP_TILES_DARK || OSM,
};
const DARK_NEEDS_FILTER = !process.env.EXPO_PUBLIC_MAP_TILES_DARK;
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';

const MapContext = createContext<L.Map | null>(null);

// Hover and focus states for the zoom control, and a stacking context so
// Leaflet's panes (z-index up to 1000) never paint over the screen's overlays.
const CSS_ID = 'meridian-leaflet-css';
const EXTRA_CSS = `
.meridian-map{isolation:isolate;z-index:0;font-family:inherit}
.meridian-map .leaflet-control-zoom{border:none!important;box-shadow:0 2px 10px rgba(0,0,0,.25)!important;border-radius:12px;overflow:hidden}
.meridian-map .leaflet-control-zoom a{width:40px;height:40px;line-height:40px;font-size:20px;background:var(--mm-bg,#fff);color:var(--mm-fg,#222);border:none;border-bottom:1px solid var(--mm-line,#ddd);transition:background .12s}
.meridian-map .leaflet-control-zoom a:last-child{border-bottom:none}
.meridian-map .leaflet-control-zoom a:hover{background:var(--mm-hover,#f0f0f0);color:var(--mm-fg,#222)}
.meridian-map .leaflet-control-zoom a:focus-visible{outline:2px solid var(--mm-ring,#4a7cff);outline-offset:-2px}
.meridian-map .leaflet-control-attribution{font-size:10px;background:var(--mm-attr,rgba(255,255,255,.7))!important;color:var(--mm-fg,#222)}
.meridian-map .leaflet-control-attribution a{color:inherit}
.meridian-map .leaflet-marker-icon.meridian-marker{background:none;border:none}
.meridian-map .leaflet-marker-icon.meridian-marker:focus-visible>div{outline:2px solid var(--mm-ring,#4a7cff);outline-offset:3px;border-radius:14px}
.meridian-map .leaflet-tooltip{border-radius:8px;border:none;box-shadow:0 2px 10px rgba(0,0,0,.25);padding:6px 9px;width:max-content;max-width:260px;white-space:normal;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;background:var(--mm-bg,#fff);color:var(--mm-fg,#222)}
.meridian-map .leaflet-tooltip:before{display:none}
.meridian-map .mm-tip-title{font-weight:600;font-size:12px;line-height:16px}
.meridian-map .mm-tip-desc{font-size:11px;line-height:15px;opacity:.75;margin-top:2px}
.meridian-map .mm-user{width:16px;height:16px;border-radius:8px;background:#2f7bff;border:3px solid #fff;box-shadow:0 0 0 2px rgba(47,123,255,.35),0 1px 4px rgba(0,0,0,.4);box-sizing:border-box}
.meridian-map .mm-tiles{filter:saturate(.8) brightness(1.02)}
.meridian-map .mm-tiles-dark{filter:invert(1) hue-rotate(180deg) brightness(.7) contrast(.85) saturate(.3)}
.meridian-map.leaflet-container{background:var(--mm-land,#e8e8e8)}
`;
function ensureCss() {
  if (typeof document === 'undefined' || document.getElementById(CSS_ID)) return;
  const el = document.createElement('style');
  el.id = CSS_ID;
  el.textContent = EXTRA_CSS;
  document.head.appendChild(el);
}

/** `#RRGGBBAA`, `#RRGGBB` or `rgba()` into the colour and opacity Leaflet wants. */
function parseColor(input?: string, fallback = '#000000'): { color: string; opacity: number } {
  if (!input) return { color: fallback, opacity: 1 };
  const hex = /^#([0-9a-f]{8})$/i.exec(input);
  if (hex) {
    const v = hex[1];
    return { color: `#${v.slice(0, 6)}`, opacity: parseInt(v.slice(6), 16) / 255 };
  }
  const short = /^#([0-9a-f]{4})$/i.exec(input);
  if (short) {
    const v = short[1];
    const full = `#${v[0]}${v[0]}${v[1]}${v[1]}${v[2]}${v[2]}`;
    return { color: full, opacity: parseInt(v[3] + v[3], 16) / 255 };
  }
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(input);
  if (rgba) {
    const [r, g, b, a] = rgba[1].split(',').map(s => parseFloat(s));
    return { color: `rgb(${r},${g},${b})`, opacity: a === undefined || Number.isNaN(a) ? 1 : a };
  }
  return { color: input, opacity: 1 };
}

const toLatLng = (c: LatLng): L.LatLngExpression => [c.latitude, c.longitude];

/** Zoom level that shows `region` in a container of this size. */
function zoomForRegion(region: Region, width: number, height: number): number {
  const w = Math.max(width, 200);
  const h = Math.max(height, 200);
  const lonDelta = Math.max(region.longitudeDelta || 0.05, 1e-5);
  const latDelta = Math.max(region.latitudeDelta || 0.05, 1e-5);
  const zLon = Math.log2((w * 360) / (256 * lonDelta));
  const zLat = Math.log2((h * 360 * Math.cos((region.latitude * Math.PI) / 180)) / (256 * latDelta));
  return Math.max(3, Math.min(19, Math.round(Math.min(zLon, zLat) * 2) / 2));
}

function regionFromMap(map: L.Map): Region {
  const b = map.getBounds();
  const c = map.getCenter();
  return {
    latitude: c.lat,
    longitude: c.lng,
    latitudeDelta: Math.abs(b.getNorth() - b.getSouth()),
    longitudeDelta: Math.abs(b.getEast() - b.getWest()),
  };
}

/**
 * Leaflet silently drops a move requested while a zoom animation is running, so a
 * second request (a route arriving just after the map flew to the destination) has
 * to wait for the first to land.
 */
function whenIdle(map: L.Map, run: () => void) {
  if ((map as any)._animatingZoom) {
    map.once('zoomend', () => setTimeout(run, 0));
  } else {
    run();
  }
}

type MapEvent = { nativeEvent: { coordinate: LatLng; position: { x: number; y: number } } };

export interface MapViewProps {
  style?: StyleProp<ViewStyle>;
  region?: Region;
  initialRegion?: Region;
  userInterfaceStyle?: 'light' | 'dark' | 'system';
  showsUserLocation?: boolean;
  onPress?: (e: MapEvent) => void;
  onPanDrag?: () => void;
  onRegionChangeComplete?: (region: Region) => void;
  onMapReady?: () => void;
  /** Leaflet's +/- buttons. On by default; the phone layout turns them off (pinch zooms). */
  zoomControl?: boolean;
  children?: React.ReactNode;
  // Native-only props the screens pass; accepted and ignored here.
  [key: string]: any;
}

export interface MapViewHandle {
  animateToRegion(region: Region, duration?: number): void;
  animateCamera(camera: { center?: LatLng; zoom?: number; heading?: number; pitch?: number }, opts?: { duration?: number }): void;
  fitToCoordinates(coords: LatLng[], opts?: { edgePadding?: { top: number; right: number; bottom: number; left: number }; animated?: boolean }): void;
  zoomBy(delta: number): void;
  getMap(): L.Map | null;
}

const MapView = forwardRef<MapViewHandle, MapViewProps>(function MapView(
  { style, region, initialRegion, userInterfaceStyle, showsUserLocation, zoomControl = true, onPress, onPanDrag, onRegionChangeComplete, onMapReady, children },
  ref,
) {
  const host = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<L.Map | null>(null);
  const tiles = useRef<L.TileLayer | null>(null);
  // When we last moved the map ourselves, so only the user's own panning is
  // reported through onRegionChangeComplete (native does not echo programmatic
  // moves back to a controlled region either). A time window rather than a
  // counter: an animated move can end in zero or several `moveend`s.
  const programmaticUntil = useRef(0);
  const markProgrammatic = (ms = 400) => {
    programmaticUntil.current = Date.now() + ms + 250;
  };
  // The last region we reported, so the controlled prop coming back round does
  // not move the map a second time.
  const emitted = useRef<Region | null>(null);
  const handlers = useRef({ onPress, onPanDrag, onRegionChangeComplete });
  handlers.current = { onPress, onPanDrag, onRegionChangeComplete };
  const dark = userInterfaceStyle === 'dark';

  useEffect(() => {
    ensureCss();
    if (!host.current) return;
    const start = region ?? initialRegion;
    const el = host.current;
    const m = L.map(el, {
      zoomControl: false,
      attributionControl: true,
      zoomSnap: 0.5,
      zoomDelta: 1,
      wheelPxPerZoomLevel: 90,
      worldCopyJump: true,
    });
    m.attributionControl.setPrefix(false);
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (start) {
      m.setView(toLatLng(start), zoomForRegion(start, w, h), { animate: false });
    } else {
      m.setView([23.78, 90.41], 13, { animate: false });
    }
    m.on('click', (e: L.LeafletMouseEvent) => {
      handlers.current.onPress?.({
        nativeEvent: {
          coordinate: { latitude: e.latlng.lat, longitude: e.latlng.lng },
          position: { x: e.containerPoint.x, y: e.containerPoint.y },
        },
      });
    });
    m.on('dragstart', () => handlers.current.onPanDrag?.());
    m.on('moveend', () => {
      if (Date.now() < programmaticUntil.current) return;
      const r = regionFromMap(m);
      emitted.current = r;
      handlers.current.onRegionChangeComplete?.(r);
    });
    // The container is laid out by flexbox after mount and on every window or
    // panel resize; Leaflet has to be told, or it draws grey strips.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el);
    // Handy for end-to-end tests and the browser console, in development only.
    if (__DEV__) (window as any).__meridianMap = m;
    setMap(m);
    onMapReady?.();
    return () => {
      ro.disconnect();
      m.remove();
      setMap(null);
    };
    // The map is created once for the life of the component.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // +/- buttons, shown on wide layouts.
  useEffect(() => {
    if (!map || !zoomControl) return;
    const control = L.control.zoom({ position: 'bottomright' }).addTo(map);
    return () => {
      control.remove();
    };
  }, [map, zoomControl]);

  // Basemap follows the app theme.
  useEffect(() => {
    if (!map) return;
    tiles.current?.remove();
    tiles.current = L.tileLayer(dark ? TILES.dark : TILES.light, {
      subdomains: 'abc',
      maxZoom: 19,
      attribution: ATTRIBUTION,
      className: dark && DARK_NEEDS_FILTER ? 'mm-tiles-dark' : 'mm-tiles',
    }).addTo(map);
    const box = host.current;
    if (box) {
      box.style.setProperty('--mm-bg', dark ? '#23262d' : '#ffffff');
      box.style.setProperty('--mm-fg', dark ? '#f1f3f6' : '#1d2127');
      box.style.setProperty('--mm-line', dark ? '#3a3e47' : '#e2e5ea');
      box.style.setProperty('--mm-hover', dark ? '#343842' : '#eef1f5');
      box.style.setProperty('--mm-attr', dark ? 'rgba(20,22,26,.75)' : 'rgba(255,255,255,.75)');
      box.style.setProperty('--mm-land', dark ? '#1b1d22' : '#e9ecef');
    }
  }, [map, dark]);

  // Controlled region: move the map when the prop moves, unless the map is
  // already showing it (which is the case right after the user panned).
  const lat = region?.latitude;
  const lon = region?.longitude;
  const latD = region?.latitudeDelta;
  const lonD = region?.longitudeDelta;
  useEffect(() => {
    if (!map || lat === undefined || lon === undefined) return;
    const c = map.getCenter();
    const size = map.getSize();
    const target = zoomForRegion(
      { latitude: lat, longitude: lon, latitudeDelta: latD ?? 0.05, longitudeDelta: lonD ?? 0.05 },
      size.x,
      size.y,
    );
    const near = Math.abs(c.lat - lat) < 1e-6 && Math.abs(c.lng - lon) < 1e-6;
    if (near && Math.abs(map.getZoom() - target) < 0.5) return;
    const e = emitted.current;
    if (e && Math.abs(e.latitude - lat) < 1e-9 && Math.abs(e.longitude - lon) < 1e-9) return;
    whenIdle(map, () => {
      markProgrammatic();
      map.setView([lat, lon], target, { animate: true, duration: 0.4 });
    });
  }, [map, lat, lon, latD, lonD]);

  useImperativeHandle(
    ref,
    () => ({
      animateToRegion(r, duration = 400) {
        if (!map) return;
        const size = map.getSize();
        whenIdle(map, () => {
          markProgrammatic(duration);
          map.setView(toLatLng(r), zoomForRegion(r, size.x, size.y), { animate: true, duration: duration / 1000 });
        });
      },
      animateCamera(camera, opts) {
        if (!map) return;
        whenIdle(map, () => {
        markProgrammatic(opts?.duration);
        const center = camera.center ? toLatLng(camera.center) : map.getCenter();
        // A camera call that carries a heading is turn-by-turn following; the map
        // does not rotate here, but it should still be at street level.
        const zoom = camera.zoom ?? (camera.heading !== undefined && map.getZoom() < 16 ? 17 : map.getZoom());
        map.setView(center, zoom, {
          animate: true,
          duration: (opts?.duration ?? 400) / 1000,
        });
        });
      },
      fitToCoordinates(coords, opts) {
        if (!map || coords.length === 0) return;
        const pad = opts?.edgePadding;
        whenIdle(map, () => {
          markProgrammatic();
          map.fitBounds(L.latLngBounds(coords.map(toLatLng)), {
            paddingTopLeft: [pad?.left ?? 24, pad?.top ?? 24],
            paddingBottomRight: [pad?.right ?? 24, pad?.bottom ?? 24],
            animate: opts?.animated !== false,
          });
        });
      },
      zoomBy(delta) {
        map?.zoomIn(delta);
      },
      getMap: () => map,
    }),
    [map],
  );

  return (
    <View style={style}>
      <div
        ref={host}
        className="meridian-map"
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
      />
      <MapContext.Provider value={map}>
        {map && showsUserLocation ? <UserLocation /> : null}
        {map ? children : null}
      </MapContext.Provider>
    </View>
  );
});

/** The blue dot. Browser geolocation, so it only moves while the tab is open. */
function UserLocation() {
  const map = useContext(MapContext);
  useEffect(() => {
    if (!map || typeof navigator === 'undefined' || !navigator.geolocation) return;
    const dot = L.marker([0, 0], {
      icon: L.divIcon({ className: 'meridian-marker', html: '<div class="mm-user"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }),
      interactive: false,
      keyboard: false,
      zIndexOffset: -500,
    });
    const halo = L.circle([0, 0], { radius: 0, weight: 0, fillColor: '#2f7bff', fillOpacity: 0.12, interactive: false });
    let shown = false;
    const id = navigator.geolocation.watchPosition(
      pos => {
        const ll: L.LatLngExpression = [pos.coords.latitude, pos.coords.longitude];
        dot.setLatLng(ll);
        halo.setLatLng(ll).setRadius(Math.min(pos.coords.accuracy || 0, 500));
        if (!shown) {
          shown = true;
          halo.addTo(map);
          dot.addTo(map);
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      dot.remove();
      halo.remove();
    };
  }, [map]);
  return null;
}

export interface MarkerProps {
  coordinate: LatLng;
  title?: string;
  description?: string;
  pinColor?: string;
  anchor?: { x: number; y: number };
  zIndex?: number;
  onPress?: () => void;
  accessibilityLabel?: string;
  children?: React.ReactNode;
  [key: string]: any;
}

const PIN_W = 28;
const PIN_H = 38;
const pinSvg = (color: string) =>
  `<svg width="${PIN_W}" height="${PIN_H}" viewBox="0 0 28 38" xmlns="http://www.w3.org/2000/svg" style="display:block;filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))"><path d="M14 1C7 1 1.5 6.4 1.5 13.2 1.5 22.4 14 37 14 37s12.5-14.6 12.5-23.8C26.5 6.4 21 1 14 1z" fill="${color}" stroke="#fff" stroke-width="2"/><circle cx="14" cy="13" r="4.5" fill="#fff"/></svg>`;

export const Marker: React.FC<MarkerProps> = ({
  coordinate,
  title,
  description,
  pinColor,
  anchor,
  zIndex,
  onPress,
  accessibilityLabel,
  children,
}) => {
  const map = useContext(MapContext);
  const hasBody = React.Children.count(children) > 0;
  const body = useMemo(() => {
    if (typeof document === 'undefined') return null;
    const el = document.createElement('div');
    el.style.position = 'absolute';
    el.style.left = '0';
    el.style.top = '0';
    return el;
  }, []);
  const marker = useRef<L.Marker | null>(null);
  const press = useRef(onPress);
  press.current = onPress;
  const ax = anchor?.x ?? 0.5;
  // The default pin is anchored at its tip; custom bodies at their centre.
  const ay = anchor?.y ?? (hasBody ? 0.5 : 1);

  useEffect(() => {
    if (!map || !body) return;
    if (!hasBody) {
      body.innerHTML = pinSvg(pinColor || '#F44336');
    }
    body.style.transform = `translate(${-ax * 100}%, ${-ay * 100}%)`;
    const m = L.marker(toLatLng(coordinate), {
      icon: L.divIcon({ className: 'meridian-marker', html: body, iconSize: [0, 0] }),
      keyboard: true,
      title: undefined,
      riseOnHover: true,
      zIndexOffset: (zIndex ?? 0) * 1000,
    });
    m.on('click', () => press.current?.());
    m.addTo(map);
    const icon = m.getElement();
    if (icon) {
      icon.setAttribute('role', 'button');
      const label = accessibilityLabel || [title, description].filter(Boolean).join('. ');
      if (label) icon.setAttribute('aria-label', label);
      // The map handles key presses on a focused marker as a click.
      icon.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          press.current?.();
        }
      });
    }
    marker.current = m;
    return () => {
      m.remove();
      marker.current = null;
    };
    // Position and tooltip are kept in sync by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, body, hasBody, pinColor, ax, ay]);

  useEffect(() => {
    marker.current?.setLatLng(toLatLng(coordinate));
  }, [coordinate.latitude, coordinate.longitude]);

  // Hover preview, built from DOM nodes so map text is never parsed as HTML.
  useEffect(() => {
    const m = marker.current;
    if (!m || !title) return;
    const tip = document.createElement('div');
    const t1 = document.createElement('div');
    t1.className = 'mm-tip-title';
    t1.textContent = title;
    tip.appendChild(t1);
    if (description) {
      const t2 = document.createElement('div');
      t2.className = 'mm-tip-desc';
      t2.textContent = description;
      tip.appendChild(t2);
    }
    m.bindTooltip(tip, { direction: 'top', offset: [0, hasBody ? -14 : -PIN_H + 6], opacity: 1 });
    return () => {
      m.unbindTooltip();
    };
  }, [title, description, map, body, hasBody, pinColor, ax, ay]);

  if (!body || !hasBody) return null;
  return createPortal(children, body);
};

export const Callout: React.FC<{ children?: React.ReactNode }> = () => null;

interface PathCommon {
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
  zIndex?: number;
  tappable?: boolean;
  onPress?: () => void;
}

function pathOptions(p: PathCommon): L.PolylineOptions {
  const stroke = parseColor(p.strokeColor);
  const fill = parseColor(p.fillColor, '#000000');
  return {
    color: stroke.color,
    opacity: p.strokeColor ? stroke.opacity : 0,
    weight: p.strokeWidth ?? 1,
    fillColor: fill.color,
    fillOpacity: p.fillColor ? fill.opacity : 0,
    dashArray: p.lineDashPattern?.join(' '),
    lineCap: 'round',
    lineJoin: 'round',
    // Draw every vertex of the route exactly; Leaflet would otherwise simplify.
    smoothFactor: 0,
    bubblingMouseEvents: false,
    interactive: !!p.onPress,
  };
}

/** Shared lifecycle for the vector shapes. */
function useShape<T extends L.Path>(make: (map: L.Map) => T, update: (shape: T) => void, p: PathCommon, deps: unknown[]) {
  const map = useContext(MapContext);
  const shape = useRef<T | null>(null);
  const press = useRef(p.onPress);
  press.current = p.onPress;
  useEffect(() => {
    if (!map) return;
    const s = make(map);
    s.on('click', () => press.current?.());
    s.addTo(map);
    shape.current = s;
    return () => {
      s.remove();
      shape.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  useEffect(() => {
    const s = shape.current;
    if (!s) return;
    update(s);
    s.setStyle(pathOptions(p));
    // Higher zIndex draws on top; Leaflet paints vector layers in insertion order.
    if ((p.zIndex ?? 0) >= 5) s.bringToFront();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, p.strokeColor, p.fillColor, p.strokeWidth, p.zIndex, p.lineDashPattern?.join(), ...deps]);
}

export const Circle: React.FC<PathCommon & { center: LatLng; radius: number; [k: string]: any }> = props => {
  useShape<L.Circle>(
    () => L.circle(toLatLng(props.center), { radius: props.radius, ...pathOptions(props) }),
    s => {
      s.setLatLng(toLatLng(props.center));
      s.setRadius(props.radius);
    },
    props,
    [props.center.latitude, props.center.longitude, props.radius],
  );
  return null;
};

export const Polyline: React.FC<PathCommon & { coordinates: LatLng[]; [k: string]: any }> = props => {
  useShape<L.Polyline>(
    () => L.polyline(props.coordinates.map(toLatLng), pathOptions(props)),
    s => s.setLatLngs(props.coordinates.map(toLatLng)),
    props,
    [props.coordinates],
  );
  return null;
};

export const Polygon: React.FC<PathCommon & { coordinates: LatLng[]; [k: string]: any }> = props => {
  useShape<L.Polygon>(
    () => L.polygon(props.coordinates.map(toLatLng), pathOptions(props)),
    s => s.setLatLngs(props.coordinates.map(toLatLng)),
    props,
    [props.coordinates],
  );
  return null;
};

export default MapView;
