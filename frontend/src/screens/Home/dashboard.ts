/**
 * Data and pure logic behind the web Home dashboard (`HomeDashboard.web.tsx`).
 *
 * Kept apart from the component so the rules that decide what the page *says*
 * (how many protections are armed, which flag is the worst, where a flag sits
 * on the plot) can be tested without a browser, and so the native bundle never
 * imports the DOM component.
 *
 * Everything here reads real state. Nothing is invented: the flags and the
 * headlines come from the same `/risk/flags` call the Map and News screens make,
 * and the Guardian rows come from what the OS (or the browser) reports.
 */
import { useCallback, useEffect, useState } from 'react';
import { riskService } from '../../services/risk.service';
import { RISK_SEVERITY_BANDS, riskBand } from '../../components/RiskFlagSheet';
import { newsFromFlags, type NewsEntry } from '../../features/risk/news';
import { DEFAULT_MAP_REGION } from '../../constants';
import type { ZoneWatchStatus } from '../../features/geofence/service';
import type { RiskFlag } from '../../types/contracts/risk';

// ---------------------------------------------------------------------------
// Risk + news summary
// ---------------------------------------------------------------------------

export interface HomeSummary {
  loading: boolean;
  failed: boolean;
  flags: RiskFlag[];
  news: NewsEntry[];
}

/** Loads the flags once, and only when `enabled` (the phone layout never asks). */
export function useHomeSummary(enabled: boolean): HomeSummary {
  const [state, setState] = useState<HomeSummary>({
    loading: true,
    failed: false,
    flags: [],
    news: [],
  });

  const load = useCallback(async () => {
    try {
      const { flags } = await riskService.getFlagsInRegion(DEFAULT_MAP_REGION);
      setState({ loading: false, failed: false, flags, news: newsFromFlags(flags) });
    } catch {
      setState({ loading: false, failed: true, flags: [], news: [] });
    }
  }, []);

  useEffect(() => {
    if (enabled) void load();
  }, [enabled, load]);

  return state;
}

/** Flag counts per severity band, in band order, bands with no flags dropped. */
export function bandCounts(flags: RiskFlag[]) {
  return RISK_SEVERITY_BANDS.map((band) => ({
    ...band,
    count: flags.filter((f) => riskBand(f.severityNow).label === band.label).length,
  })).filter((band) => band.count > 0);
}

/** The flag with the highest severity right now, or undefined when there are none. */
export function worstFlag(flags: RiskFlag[]): RiskFlag | undefined {
  return flags.reduce<RiskFlag | undefined>(
    (worst, f) => (!worst || f.severityNow > worst.severityNow ? f : worst),
    undefined,
  );
}

/**
 * Maps a coordinate onto the dashboard's plot, as percentages of its box.
 *
 * The box is the flags' own extent plus the point the app reads from (the
 * crosshair), padded by 10% so no dot sits on the edge. The minimum span stops
 * a single flag, or several at one spot, from dividing by zero and landing at
 * NaN%.
 */
export function plotBox(flags: RiskFlag[]) {
  const lats = [DEFAULT_MAP_REGION.latitude, ...flags.map((f) => f.lat)];
  const lons = [DEFAULT_MAP_REGION.longitude, ...flags.map((f) => f.lon)];
  const MIN_SPAN = 0.02;
  const pad = 0.1;

  const centre = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  const span = (values: number[]) => Math.max(Math.max(...values) - Math.min(...values), MIN_SPAN);

  const latSpan = span(lats);
  const lonSpan = span(lons);
  const minLat = centre(lats) - latSpan / 2;
  const maxLat = centre(lats) + latSpan / 2;
  const minLon = centre(lons) - lonSpan / 2;
  const maxLon = centre(lons) + lonSpan / 2;

  return {
    minLat,
    maxLat,
    minLon,
    maxLon,
    x: (lon: number) => (pad + (1 - 2 * pad) * ((lon - minLon) / lonSpan)) * 100,
    y: (lat: number) => (pad + (1 - 2 * pad) * (1 - (lat - minLat) / latSpan)) * 100,
  };
}

// ---------------------------------------------------------------------------
// Guardian
// ---------------------------------------------------------------------------

export interface GuardianState {
  zones: ZoneWatchStatus | null;
  zoneAlertsEnabled: boolean;
  voiceArmed: boolean;
  shakeEnabled: boolean;
}

export type GuardianIcon = 'target' | 'mic' | 'shake';

export interface GuardianRow {
  key: string;
  icon: GuardianIcon;
  label: string;
  on: boolean;
  detail: string;
  /** Switched on by the user but not running: a problem, not a choice. */
  warn: boolean;
}

/**
 * The three protections, as the phone layout's Guardian card reports them.
 *
 * The zone row shows what the OS reports, not what the user asked for. Those
 * disagree whenever location permission has been revoked, and "you switched it
 * on and it is not running" is the reading worth surfacing.
 */
export function guardianRows(g: GuardianState): GuardianRow[] {
  const monitoring = Boolean(g.zones?.monitoring);
  const regions = g.zones?.regionCount ?? 0;
  return [
    {
      key: 'zones',
      icon: 'target',
      label: 'Risk zone alerts',
      on: monitoring,
      detail: monitoring
        ? regions > 0
          ? `Watching ${regions} ${regions === 1 ? 'zone' : 'zones'} nearby`
          : 'Active — nothing nearby to watch'
        : g.zoneAlertsEnabled
          ? 'Switched on, but not running'
          : 'Off',
      warn: g.zoneAlertsEnabled && !monitoring,
    },
    {
      key: 'voice',
      icon: 'mic',
      label: 'Shout for help',
      on: g.voiceArmed,
      detail: g.voiceArmed ? 'Listening for your phrases' : 'Off',
      warn: false,
    },
    {
      key: 'shake',
      icon: 'shake',
      label: 'Shake for help',
      on: g.shakeEnabled,
      detail: g.shakeEnabled ? 'Watching for a hard shake' : 'Off',
      warn: false,
    },
  ];
}

export function guardianTitle(rows: GuardianRow[]): string {
  const active = rows.filter((r) => r.on).length;
  if (active === 0) return 'Nothing is armed';
  if (active === rows.length) return 'Fully protected';
  return `${active} of ${rows.length} armed`;
}

/** "Good morning" and so on. Before 5 am is still the evening. */
export function greetingFor(hour: number): string {
  if (hour < 5) return 'Good evening';
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Headlines are mostly Bangla; tag them so the browser picks a Bangla face. */
export const isBangla = (text: string) => /[ঀ-৿]/.test(text);

// ---------------------------------------------------------------------------
// The component's props (shared by the web component and the native stub)
// ---------------------------------------------------------------------------

export interface HomeDashboardProps {
  firstName: string;
  summary: HomeSummary;
  guardian: GuardianState;
  onSos: () => void;
  onReport: () => void;
  onRoute: () => void;
  onMap: () => void;
  onContacts: () => void;
  onGuardian: () => void;
  onNews: () => void;
}
