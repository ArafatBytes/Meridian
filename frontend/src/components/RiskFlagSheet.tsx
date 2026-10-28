import React from 'react';
import {
  Linking,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palette';
// The palette is `t` in this file, so the translator is `tr`. See `i18n/useT.ts`.
import { compactAgo, compactRemaining, useT, type StringKey, type Translator } from '../i18n';
import { fontFamily, radius, space, type } from '../theme/type';
import { Sheet } from './motion';
import type { RiskFlag } from '../types/contracts/risk';
import {
  clockTime,
  isScheduledFlag,
  windowText,
} from '../features/risk/scheduled';
import { outletName } from '../features/risk/news';

/**
 * The flag detail sheet. Demo beat 2's container.
 *
 * Tap a pin and see what the surface actually knows: what kind of thing it is, how
 * severe it is **right now** versus when it was observed, its half-life, how long it
 * has left, and whether it has been confirmed.
 *
 * D04 filled in the source strip with real headlines and outlets; D05 adds the
 * confirmation time and the promotion.
 *
 * Two rules this component follows, and both are load-bearing
 * -----------------------------------------------------------
 * **1. `mobilityStatement` is the only flag prose it renders.** That string was
 * produced by `app/policy/framing.py` and nothing else may produce one. Building a
 * headline here from `kind` would put the word "clash" on a map that has committed
 * never to say it (concept document §9), and it would do it in a component where no
 * invariant test is watching.
 *
 * **2. It computes nothing.** Severity now, the half-life and the expiry all arrive
 * from the server. The only arithmetic below is formatting a duration that is already
 * decided by `expiresAt`. A client that decayed flags itself would disagree with the
 * server about when one vanishes, and the disagreement would show up as a pin that is
 * on the map with zero severity.
 */

export interface RiskFlagSheetProps {
  flag: RiskFlag | null;
  /** The instant the surface was evaluated at, so the sheet can say "as of". */
  asOf: string | null;
  onClose: () => void;
}

/**
 * The severity bands, shared with the map's pin colours.
 *
 * Exported because `MapScreen` colours pins from the same table — two copies would
 * drift, and a sheet that said "High" next to an orange pin the map called "Severe"
 * reads as a bug in the data rather than in the palette.
 */
export const RISK_SEVERITY_BANDS: { min: number; color: string; label: StringKey }[] = [
  { min: 70, color: '#D32F2F', label: 'band.severe' },
  { min: 50, color: '#F57C00', label: 'band.high' },
  { min: 30, color: '#FBC02D', label: 'band.moderate' },
  { min: 0, color: '#78909C', label: 'band.low' },
];

export const riskBand = (severity: number) =>
  RISK_SEVERITY_BANDS.find(band => severity >= band.min) ??
  RISK_SEVERITY_BANDS[RISK_SEVERITY_BANDS.length - 1];

/**
 * A neutral category label.
 *
 * Deliberately **not** a translation of every `IncidentKind`. `clash` maps to
 * "Disruption", not to "Clash", because the kind is an internal routing decision and
 * the product does not characterise events to users — that is the same commitment
 * `framing.py` enforces on the server, restated in the one place a client could break
 * it. A kind with no entry falls back to "Disruption" rather than to its raw value, so
 * adding an `IncidentKind` cannot leak a new word onto the screen.
 */
const KIND_LABELS: Record<string, StringKey> = {
  road_accident: 'kind.road_accident',
  fire: 'kind.fire',
  blockade: 'kind.blockade',
  procession: 'kind.procession',
  clash: 'kind.clash',
  waterlogging: 'kind.waterlogging',
  construction: 'kind.construction',
  utility_outage: 'kind.utility_outage',
  chronic: 'kind.chronic',
  other: 'kind.other',
};

const kindLabel = (tr: Translator, kind: string) => tr(KIND_LABELS[kind] ?? 'kind.other');

/**
 * "3h 20m", "18m", "6 days" — how long until this flag leaves the surface.
 *
 * Coarsens as the number grows, because precision that cannot be acted on is noise: a
 * road-works flag with five weeks left does not need its minutes. Returns null once
 * the flag has expired, and the caller renders that case as its own line rather than
 * as "0m".
 */
function timeRemaining(
  tr: Translator,
  expiresAt: string,
  from: string | null,
): string | null {
  const end = new Date(expiresAt).getTime();
  const start = from ? new Date(from).getTime() : Date.now();
  // The coarsening itself moved to `i18n/duration.ts`, because the status page
  // and the navigation banner were each doing their own version of it and had
  // already drifted apart in English.
  return compactRemaining(tr, Math.round((end - start) / 60000));
}

/*
 * Publisher names come from `features/risk/news.ts`, which is the only copy.
 *
 * This file used to carry its own three-entry table with a raw-id fallback, on the
 * reasoning that "an id not listed here — including every fixture `sample_*` id — is
 * shown raw, so the fixture stays visibly a fixture". Two consequences made that the
 * wrong trade:
 *
 * 1. Two implementations of one function, disagreeing. The shared one maps nine
 *    publishers; this one mapped three, so a Prothom Alo flag — a real one, from
 *    live ingestion — rendered as `prothom_alo` on the sheet and as *Prothom Alo* on
 *    the news screen, in the same session.
 * 2. `sample_jugantor` on screen reads as a bug, not as a disclosure. The marking it
 *    was protecting is carried better elsewhere: the news screen lists only what a
 *    publisher published (`isNotFromThePress`), and a seeded source's `sample:` URL
 *    still does not open.
 *
 * The shared `outletName` strips the prefix and maps the id, so a fixture reference
 * to Jugantor reads as Jugantor — which is what it denotes.
 */

/** "40 min ago", "3 h ago" — relative to the instant the surface was evaluated at. */
function agoText(tr: Translator, iso: string | null, from: string | null): string | null {
  if (!iso) return null;
  const minutes = Math.round(
    ((from ? new Date(from).getTime() : Date.now()) - new Date(iso).getTime()) / 60000,
  );
  return compactAgo(tr, minutes);
}

/** Only real web links open. Fixture sources use a `sample:` scheme and go nowhere. */
const isWebLink = (url: string) => /^https?:\/\//.test(url);

function Row({ label, value }: { label: string; value: string }) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Text style={styles.rowValue}>{value}</Text>
    </View>
  );
}

const RiskFlagSheet: React.FC<RiskFlagSheetProps> = ({ flag, asOf, onClose }) => {
  const { t } = useTheme();
  const tr = useT();
  const styles = useStyles(makeStyles);
  if (!flag) return null;

  const band = riskBand(flag.severityNow);
  const remaining = timeRemaining(tr, flag.expiresAt, asOf);
  const isConfirmed = flag.status === 'confirmed';

  // How much of the original severity is left. This is the "42% severity remaining"
  // in demo beat 2, and it is the clearest single statement that the surface decays.
  const remainingPercent =
    flag.severity0 > 0 ? Math.round((flag.severityNow / flag.severity0) * 100) : 0;

  const isScheduled = isScheduledFlag(flag);

  return (
    // `dismissable`: this is a detail view the user opened by tapping a pin, so
    // a tap outside is the expected way back. Nothing is lost by closing it.
    <Sheet visible variant="bottom" onClose={onClose} dismissable padding={0}>
      <View style={styles.sheet}>
          {/* The one string the server produced through framing.py. */}
          <View style={styles.header}>
            <View style={[styles.severityDot, { backgroundColor: band.color }]} />
            <Text style={styles.statement}>{flag.mobilityStatement}</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeButton}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel={tr('common.close')}
            >
              <Ionicons name="close" size={22} color={t.textSoft} />
            </TouchableOpacity>
          </View>

          <View style={styles.badges}>
            <View style={[styles.badge, { backgroundColor: `${band.color}22` }]}>
              <Text style={[styles.badgeText, { color: band.color }]}>
                {tr(band.label)} · {tr('flag.score', { value: Math.round(flag.severityNow) })}
              </Text>
            </View>

            {/* The verification tier, visible at a glance. D05 renders the same
                distinction on the map itself; this is the explanation behind it. */}
            <View
              style={[
                styles.badge,
                {
                  backgroundColor: isConfirmed
                    ? `${t.ok}22`
                    : t.fillSoft,
                },
              ]}
            >
              <Ionicons
                name={isConfirmed ? 'checkmark-circle' : 'help-circle-outline'}
                size={13}
                color={isConfirmed ? t.okInk : t.textSoft}
              />
              <Text
                style={[
                  styles.badgeText,
                  { color: isConfirmed ? t.okInk : t.textSoft },
                ]}
              >
                {/* The count is read from the flag, not assumed. D05 made
                    "unconfirmed with 2 sources" a real state: Rumour Guard merges a
                    second account whenever it is confident the event is the same, but
                    promotes only when the publishers are independent. Hard-coding
                    "1 source" here would have mislabelled exactly the flag whose
                    provenance is most interesting. */}
                {isConfirmed
                  ? flag.sourceCount === 1
                    ? tr('flag.confirmedOne')
                    : tr('flag.confirmedMany', { count: flag.sourceCount })
                  : flag.sourceCount === 1
                    ? tr('flag.unconfirmedOne')
                    : tr('flag.unconfirmedMany', { count: flag.sourceCount })}
              </Text>
            </View>

            {isScheduled && (
              <View style={[styles.badge, { backgroundColor: `${t.info}22` }]}>
                <Ionicons name="calendar-outline" size={13} color={t.infoInk} />
                <Text style={[styles.badgeText, { color: t.infoInk }]}>
                  {tr('flag.scheduled')}
                </Text>
              </View>
            )}
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <Row label={tr('flag.category')} value={kindLabel(tr, flag.kind)} />

            {/* D09. The window comes first for a scheduled flag, because it is the
                difference between this and every other flag on the map, and because
                the badge above says "Scheduled" without saying when. */}
            {flag.validFrom && (
              <Row
                label={tr('flag.scheduledFor')}
                value={windowText(flag.validFrom, flag.validTo)}
              />
            )}

            {/* "Observed" is the wrong word for a flag read out of an announcement:
                nobody observed a procession that has not happened. For those,
                `observedAt` is when it was announced, which is what this says. */}
            <Row
              label={tr(isScheduled ? 'flag.announced' : 'flag.observed')}
              value={clockTime(flag.observedAt)}
            />

            {/* D05, and demo beat 2's "confirmed 14:31". Two different questions:
                `observed` is when the city had the event, `confirmed` is when we were
                willing to say so. Rendered only when we actually know -- a fixture
                flag authored confirmed has no moment of promotion, and substituting
                `observedAt` would claim we corroborated it the instant it happened. */}
            {isConfirmed && flag.confirmedAt && (
              <Row label={tr('flag.confirmed')} value={clockTime(flag.confirmedAt)} />
            )}
            {isConfirmed && !flag.confirmedAt && (
              <Row label={tr('flag.confirmed')} value={tr('flag.timeNotRecorded')} />
            )}

            {/* The decay story, in three lines. "74 when observed, 31 now, 42%
                remaining" is what makes beat 5 legible without narration. */}
            <Row
              label={tr('flag.severityObserved')}
              value={tr('flag.score', { value: Math.round(flag.severity0) })}
            />
            <Row
              label={tr('flag.severityNow')}
              value={tr('flag.score', { value: Math.round(flag.severityNow) })}
            />
            <Row
              label={tr('flag.remaining')}
              value={tr('flag.remainingValue', { percent: remainingPercent })}
            />

            <Row
              label={tr('flag.halfLife')}
              value={
                flag.halfLifeHours >= 48
                  ? tr('dur.days', { count: Math.round(flag.halfLifeHours / 24) })
                  : tr('dur.hours', { count: flag.halfLifeHours })
              }
            />
            <Row
              label={tr('flag.leavesMap')}
              value={remaining ? tr('flag.leavesIn', { time: remaining }) : tr('flag.expired')}
            />
            <Row
              label={tr('flag.area')}
              value={
                flag.radiusM >= 1000
                  ? tr('flag.radiusKm', { value: (flag.radiusM / 1000).toFixed(1) })
                  : tr('flag.radiusM', { value: flag.radiusM })
              }
            />

            {/* Source strip — outlet, headline, when (D04). Live flags carry the real
                article; tap it to open. The headline is the publisher's, quoted as
                provenance and shown exactly as published: it is attribution, not the
                product's claim, which is only ever the framed statement at the top.
                Fixture flags keep their raw `sample_*` ids and `sample:` links, so
                nobody — including us, at midnight on the 23rd — can mistake the
                fixture for live data. */}
            {flag.sources.length > 0 && (
              <View style={styles.sources}>
                <Text style={styles.sourcesHeading}>
                  {tr(flag.sources.length === 1 ? 'flag.source' : 'flag.sources')}
                </Text>
                {flag.sources.map((source, index) => {
                  const ago = agoText(tr, source.publishedAt, asOf);
                  const linked = isWebLink(source.url);
                  return (
                    <TouchableOpacity
                      key={`${source.sourceId}-${index}`}
                      style={styles.source}
                      disabled={!linked}
                      onPress={() => Linking.openURL(source.url)}
                      // Named publisher first: it is the licence for this layer
                      // to make the claim at all, and it is what tells the
                      // reader whether to believe the headline that follows.
                      accessibilityRole={linked ? 'link' : 'text'}
                      // The publisher's name and its headline are rendered as
                      // published, in whatever language they were written in.
                      // Only the punctuation between them comes from here.
                      accessibilityLabel={tr('flag.sourceAria', {
                        outlet: outletName(source.sourceId),
                        ago: ago ? `, ${ago}` : '',
                        title: source.title ? `. ${source.title}` : '',
                      })}
                      accessibilityState={{ disabled: !linked }}
                    >
                      <Text style={styles.sourceId}>
                        {outletName(source.sourceId)}
                        {ago ? <Text style={styles.sourceAgo}>{`  ·  ${ago}`}</Text> : null}
                      </Text>
                      {source.title ? (
                        <Text
                          style={[styles.sourceTitle, linked && styles.sourceTitleLink]}
                          numberOfLines={2}
                        >
                          {source.title}
                        </Text>
                      ) : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            {/* The tier in words, because the hollow dashed pin on the map is a
                shorthand a first-time viewer has not learnt yet. It also states the
                consequence -- that an unconfirmed flag is discounted rather than
                suppressed -- which is the half of the commitment a badge cannot carry.
                `confidence` is the server's number; this does not re-derive it. */}
            <Text style={styles.footnote}>
              {isConfirmed
                ? tr('flag.footnoteConfirmed', { count: flag.sourceCount })
                : tr('flag.footnoteUnconfirmed', {
                    percent: Math.round(flag.confidence * 100),
                  })}
            </Text>

            <Text style={styles.footnote}>{tr('flag.footnoteDecay')}</Text>
          </ScrollView>
      </View>
    </Sheet>
  );
};

const makeStyles = (t: Palette) =>
StyleSheet.create({
    // The scrim, the radius, the edge and the shadow now come from `Sheet`.
    // What is left here is the inset, which `Sheet` cannot own: the ScrollView
    // has to reach the pane's edges or its scrollbar sits inside the padding.
    sheet: {
      paddingTop: space.md,
      paddingHorizontal: space.lg,
      paddingBottom: space.xl,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: space.sm,
    },
    severityDot: {
      width: 12,
      height: 12,
      borderRadius: 6,
      marginRight: space.sm,
    },
    statement: {
      ...type.bodyStrong,
      flex: 1,
      color: t.text,
    },
    closeButton: {
      marginLeft: space.sm,
      padding: space.xs,
    },
    badges: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: space.xs,
      marginBottom: space.lg,
    },
    badge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: space.sm,
      paddingVertical: 4,
      borderRadius: radius.pill,
    },
    badgeText: {
      ...type.caption,
    },
    body: {
      flexGrow: 0,
    },
    row: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: space.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.line,
    },
    rowLabel: {
      ...type.small,
      color: t.textSoft,
    },
    rowValue: {
      ...type.label,
      color: t.text,
    },
    sources: {
      marginTop: space.xl,
    },
    sourcesHeading: {
      ...type.overline,
      color: t.textSoft,
      textTransform: 'uppercase',
      letterSpacing: 0.5,
      marginBottom: space.xs,
    },
    source: {
      paddingVertical: space.xs,
    },
    sourceId: {
      ...type.label,
      color: t.text,
    },
    sourceTitle: {
      ...type.caption,
      color: t.textSoft,
    },
    sourceTitleLink: {
      color: t.brandInk,
    },
    sourceAgo: {
      fontFamily: fontFamily.body,
      color: t.textSoft,
    },
    footnote: {
      ...type.caption,
      marginTop: space.xl,
      color: t.textFaint,
    },
  });

export default RiskFlagSheet;
