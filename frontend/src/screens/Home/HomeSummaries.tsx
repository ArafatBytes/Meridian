/**
 * The two summary cards on the web dashboard: how risky the map looks right
 * now, and the latest headlines the system read. Both come from the same
 * `/risk/flags` call the Map and News screens already make, so nothing new is
 * asked of the server, and nothing here re-derives severity (see
 * `types/contracts/risk.ts` for why).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Text, View, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../theme/ThemeProvider';
import { Glass } from '../../components/motion';
import { riskService } from '../../services/risk.service';
import { RISK_SEVERITY_BANDS, riskBand } from '../../components/RiskFlagSheet';
import { newsFromFlags, outletName, type NewsEntry } from '../../features/risk/news';
import { DEFAULT_MAP_REGION } from '../../constants';
import { Hoverable } from './Hoverable';
import type { RiskFlag } from '../../types/contracts/risk';

export interface HomeSummary {
  loading: boolean;
  failed: boolean;
  flags: RiskFlag[];
  news: NewsEntry[];
}

/** Loads the flags once, and only when `enabled` (phone layout never asks). */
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

function when(iso: string | null): string {
  if (!iso) return '';
  const at = new Date(iso);
  const today = new Date().toDateString() === at.toDateString();
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return today ? time : `${at.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

export const HomeSummaries: React.FC<{
  state: HomeSummary;
  onOpenMap: () => void;
  onOpenNews: () => void;
}> = ({ state, onOpenMap, onOpenNews }) => {
  const { t, type, space, radius } = useTheme();
  const { loading, failed, flags, news } = state;

  const counts = RISK_SEVERITY_BANDS.map((band) => ({
    ...band,
    count: flags.filter((f) => riskBand(f.severityNow).label === band.label).length,
  }));
  const top = [...flags].sort((a, b) => b.severityNow - a.severityNow)[0];

  return (
    <>
      <Hoverable onPress={onOpenMap} accessibilityLabel="Open the live map">
        <Glass padding={space.lg} radius={radius.card}>
          <Text style={[type.overline, styles.upper, { color: t.textFaint }]}>
            Risk on the map
          </Text>
          {loading ? (
            <ActivityIndicator color={t.brand} style={{ marginTop: space.md }} />
          ) : failed ? (
            <Text style={[type.small, { color: t.textSoft, marginTop: space.sm }]}>
              Could not load the map's risk reading. Open the map to try again.
            </Text>
          ) : (
            <>
              <Text style={[type.title, { color: t.text, marginTop: 2 }]}>
                {flags.length === 0
                  ? 'Nothing flagged right now'
                  : `${flags.length} active ${flags.length === 1 ? 'flag' : 'flags'}`}
              </Text>
              {flags.length > 0 && (
                <View style={[styles.chips, { marginTop: space.md, gap: space.sm }]}>
                  {counts
                    .filter((c) => c.count > 0)
                    .map((c) => (
                      <View
                        key={c.label}
                        style={[
                          styles.chip,
                          { backgroundColor: t.fillSoft, borderRadius: radius.pill },
                        ]}
                      >
                        <View style={[styles.dot, { backgroundColor: c.color }]} />
                        <Text style={[type.caption, { color: t.text }]}>
                          {c.count} {c.label}
                        </Text>
                      </View>
                    ))}
                </View>
              )}
              {top && (
                <Text
                  style={[type.small, { color: t.textSoft, marginTop: space.md }]}
                  numberOfLines={2}
                >
                  {top.mobilityStatement}
                </Text>
              )}
            </>
          )}
          <View style={[styles.cta, { marginTop: space.md }]}>
            <Text style={[type.label, { color: t.brand }]}>Open the map</Text>
            <Ionicons name="chevron-forward" size={14} color={t.brand} />
          </View>
        </Glass>
      </Hoverable>

      <Hoverable onPress={onOpenNews} accessibilityLabel="Open what we read">
        <Glass padding={space.lg} radius={radius.card}>
          <Text style={[type.overline, styles.upper, { color: t.textFaint }]}>
            In the news
          </Text>
          {loading ? (
            <ActivityIndicator color={t.brand} style={{ marginTop: space.md }} />
          ) : news.length === 0 ? (
            <Text style={[type.small, { color: t.textSoft, marginTop: space.sm }]}>
              {failed
                ? 'Could not load the headlines.'
                : 'No articles read yet. Headlines that produce a flag on the map show up here.'}
            </Text>
          ) : (
            news.slice(0, 3).map((entry, i) => (
              <View
                key={entry.key}
                style={{ marginTop: i === 0 ? space.sm : space.md }}
              >
                <Text style={[type.caption, { color: t.brand }]}>
                  {outletName(entry.outletId)}
                  <Text style={{ color: t.textFaint }}>{'  ·  ' + when(entry.publishedAt)}</Text>
                </Text>
                <Text style={[type.bodyStrong, { color: t.text }]} numberOfLines={2}>
                  {entry.title}
                </Text>
              </View>
            ))
          )}
          <View style={[styles.cta, { marginTop: space.md }]}>
            <Text style={[type.label, { color: t.brand }]}>See everything we read</Text>
            <Ionicons name="chevron-forward" size={14} color={t.brand} />
          </View>
        </Glass>
      </Hoverable>
    </>
  );
};

const styles = StyleSheet.create({
  upper: { textTransform: 'uppercase' },
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  cta: { flexDirection: 'row', alignItems: 'center', gap: 4 },
});
