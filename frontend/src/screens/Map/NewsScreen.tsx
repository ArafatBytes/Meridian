/**
 * The headlines behind the map. D09.
 *
 * Two jobs, and the second is why it looks the way it does.
 *
 * **For the demo**, it is the article beside the pin: beat 8's procession stops
 * being a square on a map and becomes an announcement you can point at, with an
 * outlet and a time on it.
 *
 * **Day to day, it is the ingestion dashboard.** Live ingestion is currently thin
 * and the fix is next phase; this is the screen that will show it improving. So the
 * header carries the agent's own last-run numbers, every sample headline is
 * labelled as sample, and the counter says *n real of m* rather than quietly
 * presenting fixture data as a day's work. A page that flattered the pipeline would
 * be worse than no page.
 *
 * It reads `GET /risk/flags` twice — once at now, once at +24h — and regroups what
 * the map already had. No new endpoint, and nothing here re-derives severity or
 * decay; `types/contracts/risk.ts` explains why that arithmetic stays on the
 * server.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../theme/ThemeProvider';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palette';
import { glassSurface } from '../../theme/surfaces';
import { Aurora } from '../../components/motion';
import { fontFamily, radius, space, type } from '../../theme/type';
import { riskService, type IngestionStatus, type MapRegion } from '../../services/risk.service';
import { messageOf } from '../../services/casework.service';
import { riskBand } from '../../components/RiskFlagSheet';
import {
  newsFromFlags,
  splitByTense,
  realCount,
  outletName,
  isWebLink,
  type NewsEntry,
} from '../../features/risk/news';
import { windowText } from '../../features/risk/scheduled';
import { DEFAULT_MAP_REGION } from '../../constants';
import { ContentWidth, useIsWide, useIsDesktop } from '../../platform';
import { PageHeader } from '../../components/web/PageHeader';
import { useTabBarClearance } from '../../navigation/metrics';

type Tab = 'today' | 'tomorrow';

/** "11:40" or "Fri 11:40" once it is not today. */
function stamp(iso: string | null): string {
  if (!iso) return 'time not given';
  const at = new Date(iso);
  const today = new Date().toDateString() === at.toDateString();
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return today ? time : `${at.toLocaleDateString([], { weekday: 'short' })} ${time}`;
}

/** The agent's own last run, in one line. Null when it has never run. */
function ingestionLine(status: IngestionStatus | null): string {
  if (!status) return 'ingestion status unavailable';
  if (status.mode === 'replay') return 'offline replay — no live reading';
  const run = status.lastRun;
  if (!run) return 'the news agent has not run yet';
  const when = stamp(run.finishedAt ?? run.startedAt);
  if (run.status === 'running') return `reading news now (started ${when})`;
  return `last read ${when} · ${run.documentsRead} article${
    run.documentsRead === 1 ? '' : 's'
  }, ${run.flagsPublished} flag${run.flagsPublished === 1 ? '' : 's'}`;
}

const NewsScreen: React.FC = () => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const wide = useIsWide();
  const desktop = useIsDesktop();
  const tabClearance = useTabBarClearance();
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const [tab, setTab] = useState<Tab>('today');
  const [entries, setEntries] = useState<NewsEntry[] | null>(null);
  const [ingestion, setIngestion] = useState<IngestionStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const region: MapRegion = DEFAULT_MAP_REGION;
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000);

    // Both instants, and the ingestion status, in one pass. `allSettled` because a
    // failed status read should not cost us the headlines — D08's lesson, where one
    // benign 404 made a whole screen look broken.
    const [now, ahead, status] = await Promise.allSettled([
      riskService.getFlagsInRegion(region),
      riskService.getFlagsInRegion(region, tomorrow),
      riskService.getIngestionStatus(),
    ]);

    if (status.status === 'fulfilled') setIngestion(status.value);

    if (now.status === 'rejected' && ahead.status === 'rejected') {
      setError(messageOf(now.reason, 'Could not load the news behind the map.'));
      setEntries([]);
      return;
    }

    const flags = [
      ...(now.status === 'fulfilled' ? now.value.flags : []),
      ...(ahead.status === 'fulfilled' ? ahead.value.flags : []),
    ];
    setEntries(newsFromFlags(flags));
    setError(null);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const { live, scheduled } = useMemo(
    () => splitByTense(entries ?? []),
    [entries],
  );
  const shown = tab === 'today' ? live : scheduled;
  // Side-by-side layout: a selection that is not in this tab's list is no selection.
  const selected = wide ? shown.find(e => e.key === selectedKey) ?? null : null;

  const list = (
    entries === null ? (
        <View style={styles.centre}>
          <ActivityIndicator size="large" color={t.brand} />
        </View>
      ) : (
        <ScrollView
          style={wide ? styles.listPane : undefined}
          contentContainerStyle={[
            styles.body,
            wide && { paddingHorizontal: 0 },
            { paddingBottom: insets.bottom + space.xxl + tabClearance },
          ]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {error && (
            <View style={styles.errorCard}>
              <Ionicons name="warning-outline" size={18} color={t.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          {shown.length > 0 && (
            <Text style={styles.counter}>
              {/* `n real of m · the rest is sample data` was the honest reading
                  while the list carried fixture rows. It no longer does —
                  `isNotFromThePress` keeps this page to articles a publisher
                  actually published — so the ratio has no second term to report
                  and the count is simply of articles. `realCount` still backs it,
                  so a non-web source slipping through would read as 0 rather than
                  being quietly counted. */}
              {realCount(shown)} article{realCount(shown) === 1 ? '' : 's'} read from{' '}
              {new Set(shown.map(e => e.outletId)).size} outlet
              {new Set(shown.map(e => e.outletId)).size === 1 ? '' : 's'}
            </Text>
          )}

          {shown.length === 0 && !error && (
            <View style={styles.emptyCard}>
              <Ionicons name="newspaper-outline" size={40} color={t.textSoft} />
              <Text style={styles.emptyTitle}>
                {tab === 'today' ? 'Nothing read yet' : 'Nothing announced'}
              </Text>
              <Text style={styles.emptyText}>
                {tab === 'today'
                  ? 'Flags on the map that came from an article appear here, newest first. The chronic layer has no article behind it, so it never shows.'
                  : 'Announcements of processions, closures and works that have not happened yet appear here, with the window they cover.'}
              </Text>
            </View>
          )}

          {shown.map(entry => {
            const band = riskBand(entry.flag.severityNow);
            const linked = isWebLink(entry.url);
            const confirmed = entry.flag.status === 'confirmed';
            const isSelected = wide && selectedKey === entry.key;
            return (
              <TouchableOpacity
                key={entry.key}
                style={[
                  styles.card,
                  wide && styles.cardWide,
                  isSelected && { borderColor: t.brand, backgroundColor: t.fillSoft },
                ]}
                activeOpacity={wide || linked ? 0.7 : 1}
                disabled={!wide && !linked}
                accessibilityRole="button"
                onPress={() => {
                  // Wide: read it here, in the pane. Phone: straight to the article.
                  if (wide) setSelectedKey(entry.key);
                  else if (linked) Linking.openURL(entry.url);
                }}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.outlet}>{outletName(entry.outletId)}</Text>
                  <Text style={styles.time}>{stamp(entry.publishedAt)}</Text>
                </View>

                <Text style={[styles.title, linked && styles.titleLink]}>{entry.title}</Text>

                {/* What the article turned into. The reason this page is not a feed
                    reader: every card is an article AND the claim it produced. */}
                <View style={styles.outcome}>
                  <View style={[styles.dot, { backgroundColor: band.color }]} />
                  <Text style={styles.outcomeText} numberOfLines={2}>
                    {entry.flag.mobilityStatement}
                  </Text>
                </View>

                <View style={styles.tags}>
                  <View style={styles.tag}>
                    <Ionicons
                      name={confirmed ? 'checkmark-circle' : 'help-circle-outline'}
                      size={12}
                      color={confirmed ? t.ok : t.textSoft}
                    />
                    <Text style={styles.tagText}>
                      {confirmed
                        ? `Confirmed · ${entry.flag.sourceCount}`
                        : `Unconfirmed · ${entry.flag.sourceCount}`}
                    </Text>
                  </View>

                  {entry.flag.validFrom && (
                    <View style={[styles.tag, { backgroundColor: `${t.info}22` }]}>
                      <Ionicons name="calendar-outline" size={12} color={t.info} />
                      <Text style={[styles.tagText, { color: t.info }]}>
                        {windowText(entry.flag.validFrom, entry.flag.validTo)}
                      </Text>
                    </View>
                  )}

                  {entry.isSample && (
                    <View style={[styles.tag, { backgroundColor: `${t.warn}22` }]}>
                      <Ionicons name="flask-outline" size={12} color={t.warn} />
                      <Text style={[styles.tagText, { color: t.warn }]}>
                        Sample data
                      </Text>
                    </View>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}

          {shown.length > 0 && (
            <Text style={styles.footnote}>
              Every headline here was published by one of the newsrooms we read, and
              tapping it opens that article. Seeded flags and the chronic layer are not
              listed, because no article produced them — they are on the map, with their
              own provenance on each flag.
            </Text>
          )}
        </ScrollView>
      )
  );

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* The ambient field, behind everything. `glassSurface` is a
          translucent fill and needs something to be translucent over —
          see the note in theme/surfaces.ts. */}
      <Aurora intensity="ambient" />
      <ContentWidth max="wide" style={wide ? styles.wideShell : undefined}>
      {wide ? (
        <View style={{ paddingHorizontal: space.xl }}>
          <PageHeader
            section="Map"
            title="What we"
            accent="read"
            lede={ingestionLine(ingestion)}
            onBack={navigation.canGoBack() ? () => navigation.goBack() : undefined}
            backLabel="Map"
          />
        </View>
      ) : (
        <>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
              <Ionicons name="arrow-back" size={24} color={t.text} />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>What we read</Text>
            <View style={{ width: 24 }} />
          </View>

          {/* The pipeline's own numbers, not a summary of this list. On a day when
              ingestion did nothing, this line is how you find that out in one glance. */}
          <View style={styles.statusBar}>
            <Ionicons name="pulse-outline" size={14} color={t.textSoft} />
            <Text style={styles.statusText} numberOfLines={2}>
              {ingestionLine(ingestion)}
            </Text>
          </View>
        </>
      )}

      <View style={styles.tabs}>
        {(
          [
            ['today', `Today · ${live.length}`],
            ['tomorrow', `Tomorrow · ${scheduled.length}`],
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <TouchableOpacity
            key={value}
            style={[styles.tab, tab === value && styles.tabActive]}
            onPress={() => setTab(value)}
          >
            <Text style={[styles.tabText, tab === value && styles.tabTextActive]}>
              {label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {wide ? (
          <View style={styles.panes}>
            <View style={[styles.listCol, !desktop && { width: 300 }]}>{list}</View>
            <View style={styles.detailCol}>
              {selected ? (
                <NewsDetail entry={selected} />
              ) : (
                <View style={styles.centre}>
                  <Ionicons name="newspaper-outline" size={40} color={t.textFaint} />
                  <Text style={styles.emptyTitle}>Select an article</Text>
                  <Text style={styles.emptyText}>
                    Pick a headline on the left to see what it produced on the map.
                  </Text>
                </View>
              )}
            </View>
          </View>
      ) : (
        list
      )}
      </ContentWidth>
    </View>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    container: { flex: 1, backgroundColor: t.bg },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: space.xl,
      paddingVertical: space.lg,
    },
    headerTitle: { ...type.heading, color: t.text },

    statusBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.xs,
      paddingHorizontal: space.xl,
      paddingBottom: space.sm,
    },
    statusText: { ...type.caption, color: t.textSoft, flex: 1 },

    tabs: {
      flexDirection: 'row',
      gap: space.sm,
      paddingHorizontal: space.xl,
      paddingBottom: space.lg,
    },
    tab: {
      paddingHorizontal: space.lg,
      paddingVertical: 6,
      borderRadius: radius.sm,
      backgroundColor: t.fillSoft,
    },
    tabActive: { backgroundColor: t.brand },
    tabText: { ...type.small, fontFamily: fontFamily.bodySemi, color: t.textSoft },
    tabTextActive: { color: t.onBrand },

    centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    wideShell: { flex: 1, minHeight: 0 },
    panes: { flex: 1, flexDirection: 'row', gap: space.xl, paddingHorizontal: space.xl, minHeight: 0 },
    listCol: { width: 380, minHeight: 0 },
    listPane: { flex: 1 },
    detailCol: {
      flex: 1,
      minWidth: 0,
      marginBottom: space.xl,
      ...glassSurface(t),
      overflow: 'hidden',
    },
    cardWide: { borderWidth: 1, borderColor: 'transparent' },
    detailBody: { padding: space.xl, gap: space.lg, maxWidth: 720 },
    detailHead: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
    detailTitle: { ...type.title, color: t.text },
    detailLabel: { ...type.overline, color: t.textFaint, textTransform: 'uppercase' },
    readButton: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: space.sm,
      backgroundColor: t.brand,
      paddingHorizontal: space.lg,
      paddingVertical: 10,
      borderRadius: radius.md,
    },
    readButtonText: { ...type.label, color: t.onBrand },
    body: { paddingHorizontal: space.xl, gap: space.lg },
    counter: { ...type.caption, color: t.textSoft },

    card: {
      ...glassSurface(t),
      padding: space.lg,
      gap: space.xs,
    },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', gap: space.sm },
    outlet: { ...type.caption, fontFamily: fontFamily.bodySemi, color: t.brand },
    time: { ...type.caption, color: t.textSoft },
    title: { ...type.body, fontFamily: fontFamily.bodySemi, color: t.text, lineHeight: 21 },
    titleLink: { color: t.brand },

    outcome: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginTop: 2 },
    dot: { width: 8, height: 8, borderRadius: 4 },
    outcomeText: { ...type.small, color: t.textSoft, flex: 1 },

    tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: 4 },
    tag: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: t.fillSoft,
      paddingHorizontal: space.sm,
      paddingVertical: 2,
      borderRadius: radius.sm,
    },
    tagText: { ...type.caption, color: t.textSoft },

    errorCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.sm,
      backgroundColor: `${t.danger}11`,
      borderRadius: radius.md,
      padding: space.lg,
    },
    errorText: { ...type.small, color: t.danger, flex: 1 },

    emptyCard: {
      alignItems: 'center',
      gap: space.sm,
      paddingVertical: space.huge,
      paddingHorizontal: space.lg,
    },
    emptyTitle: { ...type.heading, color: t.text },
    emptyText: { ...type.small, color: t.textSoft, textAlign: 'center' },

    footnote: {
      ...type.caption,
      color: t.textSoft,
      marginTop: space.sm,
      lineHeight: 16,
    },
  });

/** The selected article, in the right-hand pane on wide web screens. */
const NewsDetail: React.FC<{ entry: NewsEntry }> = ({ entry }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const band = riskBand(entry.flag.severityNow);
  const linked = isWebLink(entry.url);
  const confirmed = entry.flag.status === 'confirmed';
  return (
    <ScrollView contentContainerStyle={styles.detailBody}>
      <View style={styles.detailHead}>
        <Text style={styles.outlet}>{outletName(entry.outletId)}</Text>
        <Text style={styles.time}>{stamp(entry.publishedAt)}</Text>
      </View>
      <Text style={styles.detailTitle} selectable>{entry.title}</Text>

      <View style={{ gap: space.xs }}>
        <Text style={styles.detailLabel}>What it produced on the map</Text>
        <View style={styles.outcome}>
          <View style={[styles.dot, { backgroundColor: band.color }]} />
          <Text style={[styles.outcomeText, { color: t.text }]} selectable>
            {entry.flag.mobilityStatement}
          </Text>
        </View>
        <Text style={styles.time}>
          {band.label} severity · {confirmed ? 'Confirmed' : 'Unconfirmed'} by{' '}
          {entry.flag.sourceCount} source{entry.flag.sourceCount === 1 ? '' : 's'}
        </Text>
      </View>

      {entry.flag.validFrom && (
        <View style={{ gap: space.xs }}>
          <Text style={styles.detailLabel}>When</Text>
          <Text style={styles.outcomeText}>
            {windowText(entry.flag.validFrom, entry.flag.validTo)}
          </Text>
        </View>
      )}

      {entry.isSample && (
        <View style={[styles.tag, { backgroundColor: `${t.warn}22`, alignSelf: 'flex-start' }]}>
          <Ionicons name="flask-outline" size={12} color={t.warn} />
          <Text style={[styles.tagText, { color: t.warn }]}>Sample data</Text>
        </View>
      )}

      {linked && (
        <TouchableOpacity
          style={styles.readButton}
          onPress={() => Linking.openURL(entry.url)}
          accessibilityLabel="Read the article"
        >
          <Text style={styles.readButtonText}>Read the article</Text>
          <Ionicons name="open-outline" size={16} color={t.onBrand} />
        </TouchableOpacity>
      )}
    </ScrollView>
  );
};

export default NewsScreen;
