/**
 * CameraView.tsx
 *
 * AR-first camera component:
 *  - Renders the native ARCore/ARKit camera feed via ARNativeViewWithRef, which
 *    owns the AR session lifecycle (useARSession) and drives the 60fps
 *    world-locked label projection loop.
 *  - Automatically falls back to VisionCamera (2D) when the device has no AR
 *    support, or if the native AR view fails to mount for any reason — see
 *    ARNativeView's internal error boundary.
 *  - captureFrame() is a single abstraction over both paths: AR native capture
 *    when available, VisionCamera takePhoto() otherwise. Every other hook in
 *    the app (voice tool calls, interactive guide loop, scan) should call
 *    workflowStore's captureFrame() and never reach into a specific camera API.
 *  - groundLastImage() closes the VLM → 3D anchor loop: calls the backend's
 *    /ground-label endpoint, then hit-tests + anchors the results via
 *    useARGrounding so AROverlayLayer can render real world-locked markers.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import { StyleSheet, View, Text } from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
} from 'react-native-vision-camera';
import * as FileSystem from 'expo-file-system';
import { ARNativeViewWithRef } from '../ar/ARNativeView';
import { AROverlayLayer } from '../ar/AROverlayLayer';
import { ARTrackingStatus } from '../ar/ARTrackingStatus';
import { useARSession } from '../../hooks/useARSession';
import { useARGrounding } from '../../hooks/useARGrounding';
import { useWorkflowStore, type GroundLabelOptions } from '../../store/workflowStore';
import { useARAnchorStore } from '../../store/arAnchorStore';
import { BACKEND_URL } from '../../src/config';

export function CameraView() {
  const { hasPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const fallbackCameraRef = useRef<Camera>(null);

  const { captureFrame: captureArFrame } = useARSession();
  const { groundLabels } = useARGrounding();
  const setCaptureFrame = useWorkflowStore((s) => s.setCaptureFrame);
  const setGroundLastImage = useWorkflowStore((s) => s.setGroundLastImage);
  const trackingState = useARAnchorStore((s) => s.trackingState);
  const arSupported = trackingState !== 'unsupported';

  // ── Request camera permission on mount ─────────────────────────────────────
  useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission]);

  // ── Universal captureFrame — AR native path preferred, VisionCamera fallback
  const captureFrame = useCallback(async (): Promise<{ base64: string }> => {
    if (arSupported) {
      try {
        return await captureArFrame();
      } catch (e) {
        console.warn('[CameraView] AR captureFrame failed, trying VisionCamera fallback:', e);
      }
    }
    const cam = fallbackCameraRef.current;
    if (!cam) throw new Error('[CameraView] No camera available');
    const photo = await cam.takePhoto({ flash: 'off', enableShutterSound: false });
    const base64 = await FileSystem.readAsStringAsync(`file://${photo.path}`, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return { base64 };
  }, [arSupported, captureArFrame]);

  // ── groundLastImage — the real VLM → 3D anchor pipeline ─────────────────────
  const groundLastImage = useCallback(
    async (imageB64: string, opts: GroundLabelOptions): Promise<void> => {
      try {
        const res = await fetch(`${BACKEND_URL}/ground-label`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_b64: imageB64,
            query: opts.query,
            component_labels: opts.componentLabels,
            max_labels: opts.componentLabels?.length || 4,
          }),
        });
        if (!res.ok) throw new Error(`/ground-label HTTP ${res.status}`);
        const data = await res.json();
        if (Array.isArray(data.labels) && data.labels.length > 0) {
          await groundLabels(data.labels);
        }
      } catch (e) {
        console.warn('[CameraView] groundLastImage failed (non-fatal):', e);
      }
    },
    [groundLabels]
  );

  useEffect(() => {
    setCaptureFrame(captureFrame);
  }, [captureFrame, setCaptureFrame]);

  useEffect(() => {
    setGroundLastImage(groundLastImage);
  }, [groundLastImage, setGroundLastImage]);

  // ── Device has no AR support at all — VisionCamera-only branch ─────────────
  if (!arSupported) {
    if (!hasPermission) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>Camera Permission Required</Text>
          <Text style={styles.errorText}>
            Please grant camera access in your device settings.
          </Text>
        </View>
      );
    }
    if (!device) {
      return (
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>No Camera Found</Text>
          <Text style={styles.errorText}>
            Unable to access a rear camera on this device.
          </Text>
        </View>
      );
    }
    return (
      <>
        <Camera
          ref={fallbackCameraRef}
          style={StyleSheet.absoluteFill}
          device={device}
          isActive={true}
          photo={true}
        />
        <AROverlayLayer />
        <ARTrackingStatus />
      </>
    );
  }

  // ── AR path — native camera feed owns the hardware, world-locked labels ────
  return (
    <>
      <ARNativeViewWithRef
        style={StyleSheet.absoluteFill}
        fallbackCameraRef={fallbackCameraRef}
        device={device}
        hasPermission={hasPermission}
      />
      <AROverlayLayer />
      <ARTrackingStatus />
    </>
  );
}

const styles = StyleSheet.create({
  errorContainer: {
    flex: 1,
    backgroundColor: '#0a0c12',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 12,
  },
  errorTitle: {
    color: '#EF4444',
    fontSize: 18,
    fontWeight: '700',
  },
  errorText: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 22,
  },
});
