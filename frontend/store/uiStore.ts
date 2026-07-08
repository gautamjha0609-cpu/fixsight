import { create } from 'zustand';

type ThemeMode = 'operational' | 'critical';
type SheetPosition = 'collapsed' | 'half' | 'full';
export type ToastType = 'error' | 'info' | 'success';

export interface ToastState {
  id: number;
  message: string;
  type: ToastType;
}

interface UiState {
  theme: ThemeMode;
  sheetPosition: SheetPosition;
  activeHazardId: string | null;
  isLandscape: boolean;
  toast: ToastState | null;
  setTheme: (theme: ThemeMode) => void;
  setSheetPosition: (pos: SheetPosition) => void;
  setActiveHazardId: (id: string | null) => void;
  setIsLandscape: (isLandscape: boolean) => void;

  /** Shows an inline glass-style banner instead of a blocking native alert(). */
  showToast: (message: string, type?: ToastType) => void;
  dismissToast: () => void;
}

let toastIdCounter = 0;

export const useUiStore = create<UiState>((set) => ({
  theme: 'operational',
  sheetPosition: 'collapsed',
  activeHazardId: null,
  isLandscape: false,
  toast: null,
  setTheme: (theme) => set({ theme }),
  setSheetPosition: (sheetPosition) => set({ sheetPosition }),
  setActiveHazardId: (activeHazardId) => set({ activeHazardId }),
  setIsLandscape: (isLandscape) => set({ isLandscape }),

  showToast: (message, type = 'info') => {
    toastIdCounter += 1;
    set({ toast: { id: toastIdCounter, message, type } });
  },
  dismissToast: () => set({ toast: null }),
}));
