/**
 * Toast.tsx
 *
 * Inline glass-style banner — replaces blocking native alert() calls for
 * network/scan errors so a failure doesn't stop the app cold with a modal
 * dialog that clashes with the rest of the AR UI.
 */

import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUiStore, type ToastType } from '../../store/uiStore';

const AUTO_DISMISS_MS = 3800;

const ACCENTS: Record<ToastType, { color: string; Icon: typeof Info }> = {
  error:   { color: '#EF4444', Icon: AlertTriangle },
  success: { color: '#10B981', Icon: CheckCircle2 },
  info:    { color: '#3B82F6', Icon: Info },
};

export function Toast() {
  const toast = useUiStore((s) => s.toast);
  const dismissToast = useUiStore((s) => s.dismissToast);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismissToast, AUTO_DISMISS_MS);
    return () => clearTimeout(timer);
  }, [toast?.id]);

  if (!toast) return null;

  const { color, Icon } = ACCENTS[toast.type];

  return (
    <Animated.View
      key={toast.id}
      entering={FadeInDown.duration(280)}
      exiting={FadeOutUp.duration(220)}
      style={[styles.container, { top: insets.top + 56 }]}
      pointerEvents="none"
    >
      <View style={[styles.card, { borderColor: `${color}66` }]}>
        <BlurView intensity={70} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.tint]} />
        <Icon size={17} color={color} strokeWidth={2.2} />
        <Text style={styles.text} numberOfLines={2}>{toast.message}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 500,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 420,
    width: '100%',
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 8,
  },
  tint: {
    backgroundColor: 'rgba(15,18,25,0.55)',
  },
  text: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
});
