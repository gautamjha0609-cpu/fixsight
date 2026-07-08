/**
 * arAnchorStore.ts
 * 
 * Zustand store for 3D AR world anchors.
 * 
 * Design decisions:
 * - screenX / screenY / depth / isVisible are Reanimated SharedValues
 *   so the native bridge can update them at 60fps without triggering
 *   React re-renders. Skia reads them directly on the UI thread.
 * - The store only holds JS-side metadata. The real 3D tracking is done
 *   natively by ARKit / ARCore.
 */

import { create } from 'zustand';
import { makeMutable, SharedValue, withTiming } from 'react-native-reanimated';
import type { ARScreenPoint } from '../modules/ar-session';

// ─── Label matching helper ─────────────────────────────────────────────────────
// Anchor labels come from Moondream ("Cooling Fan"); component labels come from
// the scan-scene VLM ("cooling fan"). Normalizing both lets mode-aware focus
// (Explain/Guide/Troubleshoot/voice) match them without relying on exact ids.
export function normalizeLabel(label: string | null | undefined): string {
  return (label ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ARAnchor {
  id: string;
  label: string;
  instruction?: string;     // Moondream action hint — shown as subtitle
  color: string;            // hex — '#10B981' green default
  worldMatrix: number[];    // 16-element 4×4 flat row-major from hitTest()
  createdAt: number;        // ms timestamp
  confidence?: number;      // Moondream pointing confidence 0-1 — renders as a
                             // thinner/dimmer ring below ~0.6 so uncertainty is
                             // visible instead of implied false precision

  // These SharedValues are updated by the native 60fps projection loop.
  // Skia reads them directly — zero React renders per frame update.
  screenX: SharedValue<number>;
  screenY: SharedValue<number>;
  depth: SharedValue<number>;
  isVisible: SharedValue<boolean>;

  // Mode-aware glow/fade — driven by setFocus(), animates smoothly on the UI
  // thread with zero VLM calls (Explain/Guide step changes, voice highlight_target).
  emphasis: SharedValue<number>;
}

export type ARTrackingStateType =
  | 'initializing'
  | 'normal'
  | 'limited'
  | 'not_available'
  | 'unsupported';

// Resolves an anchor's final emphasis from the two independent concerns:
//   visibleLabels — Troubleshoot's "only show related parts" (null = all shown)
//   focusLabel    — Explain/Guide/voice's "glow this one, dim the rest"
function computeEmphasis(
  anchor: Pick<ARAnchor, 'label' | 'id'>,
  focusLabel: string | null,
  visibleLabels: string[] | null
): number {
  const normLabel = normalizeLabel(anchor.label);
  const normId = normalizeLabel(anchor.id);

  if (visibleLabels) {
    const isVisible = visibleLabels.some((l) => {
      const n = normalizeLabel(l);
      return n === normLabel || n === normId;
    });
    if (!isVisible) return 0;
  }

  if (!focusLabel) return 1;
  const target = normalizeLabel(focusLabel);
  return target === normLabel || target === normId ? 1 : 0.28;
}

interface ARAnchorState {
  anchors: ARAnchor[];
  trackingState: ARTrackingStateType;
  isSessionActive: boolean;
  focusLabel: string | null;
  visibleLabels: string[] | null;

  // Actions
  addAnchor: (a: Omit<ARAnchor, 'screenX' | 'screenY' | 'depth' | 'isVisible' | 'emphasis'>) => void;
  removeAnchor: (id: string) => void;
  clearAll: () => void;

  /**
   * Called every frame by useARSession's projection loop.
   * Updates only SharedValues — no React re-render triggered.
   */
  updatePositions: (positions: ARScreenPoint[]) => void;

  /**
   * Glow one anchor (by label or id) and fade the rest — purely local, zero
   * network/VLM cost. Pass null to show every visible anchor at full emphasis.
   */
  setFocus: (labelOrId: string | null) => void;

  /**
   * Restricts which anchors are shown at all (Troubleshoot: only related
   * parts). Pass null to show every grounded anchor. Purely local — the
   * anchors were already placed at scan time, this only filters visibility.
   */
  setVisibleSet: (labelsOrIds: string[] | null) => void;

  setTrackingState: (state: ARTrackingStateType) => void;
  setSessionActive: (active: boolean) => void;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useARAnchorStore = create<ARAnchorState>((set, get) => ({
  anchors: [],
  trackingState: 'initializing',
  isSessionActive: false,
  focusLabel: null,
  visibleLabels: null,

  addAnchor: (anchorData) => {
    const anchor: ARAnchor = {
      ...anchorData,
      screenX: makeMutable(0),
      screenY: makeMutable(0),
      depth: makeMutable(1),
      isVisible: makeMutable(false),
      emphasis: makeMutable(1),
    };
    set((state) => ({ anchors: [...state.anchors, anchor] }));
    // New anchors should respect whatever focus/visibility is already active.
    const { focusLabel, visibleLabels } = get();
    anchor.emphasis.value = withTiming(computeEmphasis(anchor, focusLabel, visibleLabels), { duration: 320 });
  },

  removeAnchor: (id) => {
    set((state) => ({
      anchors: state.anchors.filter((a) => a.id !== id),
    }));
  },

  clearAll: () => {
    set({ anchors: [], focusLabel: null, visibleLabels: null });
  },

  setFocus: (labelOrId) => {
    set({ focusLabel: labelOrId });
    const { anchors, visibleLabels } = get();
    for (const anchor of anchors) {
      anchor.emphasis.value = withTiming(computeEmphasis(anchor, labelOrId, visibleLabels), { duration: 320 });
    }
  },

  setVisibleSet: (labelsOrIds) => {
    set({ visibleLabels: labelsOrIds });
    const { anchors, focusLabel } = get();
    for (const anchor of anchors) {
      anchor.emphasis.value = withTiming(computeEmphasis(anchor, focusLabel, labelsOrIds), { duration: 320 });
    }
  },

  updatePositions: (positions) => {
    // Build lookup for O(1) access
    const posMap = new Map(positions.map((p) => [p.id, p]));

    // Mutate SharedValues directly — bypasses React scheduler entirely
    for (const anchor of get().anchors) {
      const pos = posMap.get(anchor.id);
      if (pos) {
        anchor.screenX.value = pos.screenX;
        anchor.screenY.value = pos.screenY;
        anchor.depth.value = pos.depth;
        anchor.isVisible.value = pos.isVisible;
      }
    }
    // Note: no set() call — SharedValue mutations are not Zustand state changes
  },

  setTrackingState: (state) => set({ trackingState: state }),
  setSessionActive: (active) => set({ isSessionActive: active }),
}));
