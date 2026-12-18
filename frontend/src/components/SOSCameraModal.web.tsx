/**
 * SOS evidence video in the browser: getUserMedia + MediaRecorder.
 *
 * Same contract as the native modal: it records for SOS_VIDEO_DURATION_SECONDS
 * and hands back a URI (here a blob: URL; `useSOS` reads it into the upload).
 * If the camera is refused or missing it calls `onError`, which sends the SOS
 * without video. The alert never depends on the camera.
 *
 * Browsers record WebM (Chrome, Firefox) or MP4 (Safari, recent Chrome). MP4 is
 * preferred because it plays in more mail clients; the backend keeps whatever
 * extension `useSOS` gives the file and attaches it unchanged.
 *
 * On a laptop this is a centred panel, on a phone it fills the screen.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { useTheme } from '../theme/ThemeProvider';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palette';
import { fontFamily, radius, space, type } from '../theme/type';
import { SOS_VIDEO_BITRATE, SOS_VIDEO_DURATION_SECONDS } from '../constants';
import { useIsWide } from '../platform';

interface Props {
  visible: boolean;
  onClose: () => void;
  onVideoRecorded: (uri: string) => void;
  onError: (error: string) => void;
}

const MIME_CANDIDATES = [
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickMimeType(isSupported: (m: string) => boolean): string | undefined {
  return MIME_CANDIDATES.find(m => isSupported(m));
}

type Phase = 'asking' | 'recording' | 'done';

export const SOSCameraModal: React.FC<Props> = ({ visible, onClose, onVideoRecorded, onError }) => {
  const { t } = useTheme();
  const styles = useStyles(makeStyles);
  const wide = useIsWide();
  const { height } = useWindowDimensions();

  const videoEl = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  // Set when the user cancels, so the recorder's `onstop` does not send.
  const discard = useRef(false);

  const [phase, setPhase] = useState<Phase>('asking');
  const [countdown, setCountdown] = useState(SOS_VIDEO_DURATION_SECONDS);
  const [silent, setSilent] = useState(false);

  const release = useCallback(() => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoEl.current) videoEl.current.srcObject = null;
  }, []);

  const finish = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') recorder.stop();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    discard.current = false;
    chunks.current = [];
    setPhase('asking');
    setCountdown(SOS_VIDEO_DURATION_SECONDS);
    setSilent(false);

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        onError('This browser cannot record video.');
        return;
      }
      let stream: MediaStream | null = null;
      let mute = false;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
          audio: true,
        });
      } catch (first: any) {
        // A refused microphone must not cost the video: try the camera alone.
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          mute = true;
        } catch (second: any) {
          if (!cancelled) {
            const denied = second?.name === 'NotAllowedError' || first?.name === 'NotAllowedError';
            onError(denied
              ? 'Camera access was blocked in your browser.'
              : 'No working camera was found.');
          }
          return;
        }
      }
      if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      setSilent(mute);
      if (videoEl.current) {
        videoEl.current.srcObject = stream;
        videoEl.current.play().catch(() => {});
      }

      try {
        const mimeType = pickMimeType(m => MediaRecorder.isTypeSupported(m));
        const recorder = new MediaRecorder(stream, {
          ...(mimeType ? { mimeType } : {}),
          videoBitsPerSecond: SOS_VIDEO_BITRATE,
        });
        recorderRef.current = recorder;
        recorder.ondataavailable = e => { if (e.data.size > 0) chunks.current.push(e.data); };
        recorder.onstop = () => {
          const send = !discard.current;
          const blob = new Blob(chunks.current, { type: recorder.mimeType || mimeType || 'video/webm' });
          release();
          setPhase('done');
          if (!send) return;
          if (blob.size === 0) {
            onError('The recording came out empty.');
            return;
          }
          onVideoRecorded(URL.createObjectURL(blob));
        };
        recorder.start(1000);
        setPhase('recording');
      } catch (problem: any) {
        release();
        onError(problem?.message ?? 'The browser could not start recording.');
      }
    })();

    return () => {
      cancelled = true;
      discard.current = true;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      recorderRef.current = null;
      release();
    };
    // Re-run only when the modal opens or closes; the callbacks are stable by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // The timer is a plain interval: the clip length is a fixed, short, known number.
  useEffect(() => {
    if (phase !== 'recording') return;
    if (countdown <= 0) { finish(); return; }
    const timer = setTimeout(() => setCountdown(c => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [phase, countdown, finish]);

  const cancel = () => {
    discard.current = true;
    finish();
    release();
    onClose();
  };

  if (!visible) return null;

  const panelHeight = wide ? Math.min(560, height - 64) : height;

  return (
    <Modal transparent visible animationType="fade" onRequestClose={cancel}>
      <View style={[styles.scrim, wide && styles.scrimWide]}>
        <View style={[styles.panel, wide ? [styles.panelWide, { height: panelHeight }] : styles.panelFull]}>
          {React.createElement('video', {
            ref: (node: HTMLVideoElement | null) => {
              videoEl.current = node;
              if (node && streamRef.current && !node.srcObject) node.srcObject = streamRef.current;
            },
            muted: true,
            playsInline: true,
            autoPlay: true,
            'aria-label': 'Camera preview',
            style: { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', transform: 'none' },
          })}

          <View style={styles.overlay} pointerEvents="box-none">
            <View style={styles.topBar}>
              <View style={styles.badge}><Text style={styles.badgeText}>EMERGENCY MODE</Text></View>
            </View>

            <View style={styles.center}>
              {phase === 'asking' ? (
                <View style={styles.askBox}>
                  <Ionicons name="videocam" size={36} color="#fff" />
                  <Text style={styles.askTitle}>Allow the camera to record evidence</Text>
                  <Text style={styles.askText}>
                    Your browser is asking for camera and microphone access. If you would rather not,
                    your location is still sent.
                  </Text>
                </View>
              ) : (
                <>
                  <Text style={styles.timer}>{countdown}</Text>
                  <View style={styles.recording}>
                    <View style={[styles.dot, countdown % 2 === 0 && { opacity: 0.35 }]} />
                    <Text style={styles.recordingText}>
                      {phase === 'recording' ? (silent ? 'Recording (no sound)' : 'Recording evidence') : 'Sending'}
                    </Text>
                  </View>
                </>
              )}
            </View>

            <View style={styles.bottom}>
              <Text style={styles.footer}>
                {phase === 'asking' ? 'Waiting for your browser' : `Video sends automatically in ${countdown}s`}
              </Text>
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={cancel}
                  style={({ hovered }: any) => [styles.ghost, hovered && styles.ghostHover]}
                >
                  <Text style={styles.ghostText}>Cancel SOS</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => (phase === 'recording' ? finish() : onError('You chose to send without video.'))}
                  style={({ hovered }: any) => [styles.send, { backgroundColor: t.danger }, hovered && { opacity: 0.88 }]}
                >
                  <Text style={styles.sendText}>{phase === 'recording' ? 'Send now' : 'Send without video'}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const makeStyles = (t: Palette) =>
  StyleSheet.create({
    scrim: { flex: 1, backgroundColor: '#000' },
    scrimWide: { backgroundColor: t.scrim, alignItems: 'center', justifyContent: 'center', padding: space.xl },
    panel: { backgroundColor: '#000', overflow: 'hidden' },
    panelFull: { flex: 1 },
    panelWide: { width: '100%', maxWidth: 720, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth * 2, borderColor: t.line },
    overlay: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'space-between', padding: space.xl },
    topBar: { alignItems: 'center' },
    badge: { backgroundColor: 'rgba(239,68,68,0.92)', paddingVertical: 8, paddingHorizontal: 20, borderRadius: 30 },
    badgeText: { fontFamily: fontFamily.bodySemi, color: '#fff', fontSize: 13, letterSpacing: 2 },
    center: { alignItems: 'center', justifyContent: 'center' },
    timer: { color: '#fff', fontSize: 96, fontFamily: fontFamily.body, fontVariant: ['tabular-nums'] },
    recording: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: 'rgba(0,0,0,0.35)', paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20 },
    dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#F87171' },
    recordingText: { fontFamily: fontFamily.bodyMedium, color: '#E5E7EB', fontSize: 15 },
    askBox: { alignItems: 'center', gap: space.sm, maxWidth: 380 },
    askTitle: { ...type.heading, color: '#fff', textAlign: 'center' },
    askText: { ...type.small, color: 'rgba(255,255,255,0.8)', textAlign: 'center' },
    bottom: { alignItems: 'center', gap: space.md },
    footer: { fontFamily: fontFamily.bodyMedium, color: 'rgba(255,255,255,0.7)', fontSize: 14 },
    actions: { flexDirection: 'row', gap: space.md, width: '100%', maxWidth: 420, alignSelf: 'center' },
    ghost: { flex: 1, paddingVertical: space.md, borderRadius: radius.md, alignItems: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)' },
    ghostHover: { backgroundColor: 'rgba(255,255,255,0.12)' },
    ghostText: { ...type.bodyStrong, color: '#fff' },
    send: { flex: 1, paddingVertical: space.md, borderRadius: radius.md, alignItems: 'center' },
    sendText: { ...type.bodyStrong, color: t.onBrand },
  });
