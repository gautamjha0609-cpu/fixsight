/**
 * ARNativeView.tsx
 *
 * Wraps the native ARSCNView/GLSurfaceView with an Error Boundary.
 *
 * WHY THIS FILE USED TO CRASH:
 *   The native view (ARSessionView) is registered through the Expo Modules API
 *   (`View(ARSessionView::class) { ... }` in ARSessionModule). Views registered
 *   this way must be loaded on the JS side with `requireNativeViewManager` from
 *   `expo-modules-core`, NOT with `requireNativeComponent` from `react-native`.
 *
 *   `requireNativeComponent` is the legacy RN bridge API — it asks
 *   `UIManager.getViewManagerConfig()` for the view's config and expects a
 *   classic ViewManager shape (with `bubblingEventTypes` etc). Expo's view
 *   manager adapter doesn't publish that shape the same way, so RN reads
 *   `null` where it expects an event map and hard-crashes the instant it
 *   tries to attach a listener — "Cannot read property 'bubblingEventTypes'
 *   of null". `requireNativeViewManager` talks to Expo's own module registry
 *   instead and works correctly on both the old and new architecture.
 *
 * SAFETY NET:
 *   ARViewErrorBoundary still wraps the view and falls back to VisionCamera
 *   for the camera feed if anything native goes wrong (e.g. ARCore missing,
 *   an old/incompatible build installed, or a device that fails to init).
 */

import React from 'react';
import { StyleSheet, StyleProp, ViewStyle, View } from 'react-native';
import { requireNativeViewManager } from 'expo-modules-core';
import { Camera, CameraDevice } from 'react-native-vision-camera';

// ── Attempt to load native view at import time ────────────────────────────────
// The argument is the Expo module's Name(), not the view class name — a single
// module can expose one view via `requireNativeViewManager(moduleName)`.
let NativeARView: React.ComponentType<{ style?: StyleProp<ViewStyle> }> | null = null;
try {
  NativeARView = requireNativeViewManager<{ style?: StyleProp<ViewStyle> }>('ARSessionModule');
} catch (e) {
  console.warn('[ARNativeView] requireNativeViewManager failed (will use VisionCamera):', e);
}

// ── VisionCamera fallback ─────────────────────────────────────────────────────
interface FallbackProps {
  style?: StyleProp<ViewStyle>;
  cameraRef?: React.RefObject<Camera>;
  device?: CameraDevice;
  hasPermission?: boolean;
}

function VisionCameraFallback({ style, cameraRef, device, hasPermission }: FallbackProps) {
  if (!hasPermission || !device) {
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, style]} />;
  }
  return (
    <Camera
      ref={cameraRef}
      style={[StyleSheet.absoluteFill, style]}
      device={device}
      isActive={true}
      photo={true}
    />
  );
}

// ── Error Boundary — catches bubblingEventTypes at render time ────────────────
interface BoundaryProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  cameraRef?: React.RefObject<Camera>;
  device?: CameraDevice;
  hasPermission?: boolean;
}
interface BoundaryState { crashed: boolean }

class ARViewErrorBoundary extends React.Component<BoundaryProps, BoundaryState> {
  constructor(props: BoundaryProps) {
    super(props);
    this.state = { crashed: false };
  }

  static getDerivedStateFromError(): BoundaryState {
    return { crashed: true };
  }

  componentDidCatch(error: Error) {
    console.warn(
      '[ARNativeView] Crash caught by ErrorBoundary — falling back to VisionCamera.\n' +
      'Run `eas build --platform android --profile development` to get the fixed build.\n' +
      'Error: ' + error.message
    );
  }

  render() {
    if (this.state.crashed) {
      return (
        <VisionCameraFallback
          style={this.props.style}
          cameraRef={this.props.cameraRef}
          device={this.props.device}
          hasPermission={this.props.hasPermission}
        />
      );
    }
    return this.props.children;
  }
}

// ── Simple ARNativeView (no ref needed) ──────────────────────────────────────
interface Props { style?: StyleProp<ViewStyle> }

export function ARNativeView({ style }: Props) {
  if (!NativeARView) {
    return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }, style]} />;
  }
  return (
    <ARViewErrorBoundary style={style}>
      <NativeARView style={[StyleSheet.absoluteFill, style]} />
    </ARViewErrorBoundary>
  );
}

// ── ARNativeViewWithRef (used by CameraView — exposes camera ref for fallback)
interface WithRefProps {
  style?: StyleProp<ViewStyle>;
  fallbackCameraRef?: React.RefObject<Camera>;
  device?: CameraDevice;
  hasPermission?: boolean;
}

export function ARNativeViewWithRef({
  style,
  fallbackCameraRef,
  device,
  hasPermission,
}: WithRefProps) {
  if (!NativeARView) {
    // Native view never registered → go straight to VisionCamera
    console.warn('[ARNativeView] Not registered — using VisionCamera.');
    return (
      <VisionCameraFallback
        style={style}
        cameraRef={fallbackCameraRef}
        device={device}
        hasPermission={hasPermission}
      />
    );
  }

  return (
    <ARViewErrorBoundary
      style={style}
      cameraRef={fallbackCameraRef}
      device={device}
      hasPermission={hasPermission}
    >
      <NativeARView style={[StyleSheet.absoluteFill, style]} />
    </ARViewErrorBoundary>
  );
}
