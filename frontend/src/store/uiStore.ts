import { create } from 'zustand';
import type { PrimitiveKind, ServoModel } from '../api/types';

export type LeftPanel = 'build' | 'movements';
export type Tool = 'select' | 'move' | 'rotate' | 'scale';

export type ModalState =
  | { type: 'primitive'; kind: PrimitiveKind }
  | { type: 'servo'; model: ServoModel }
  | { type: 'snap' }
  | { type: 'openMovement' }
  | { type: 'keyframes' }
  | { type: 'exportPi0' }
  | { type: 'confirmRun' }
  | { type: 'saveAction' }
  | { type: 'confirmNew' };

export type ConnectionState = 'offline' | 'online' | 'mock' | 'ble' | 'lost';

export const NARROW_VIEWPORT_PX = 980;
const isNarrowViewport = () => typeof window !== 'undefined' && window.innerWidth < NARROW_VIEWPORT_PX;

export interface Toast {
  id: number;
  tone: 'info' | 'success' | 'error';
  text: string;
}

interface UiState {
  /** Which left panel is shown; `null` = drawer collapsed to its edge tabs. */
  leftPanel: LeftPanel | null;
  rightOpen: boolean;
  tool: Tool;
  modal: ModalState | null;
  projectName: string;
  server: { online: boolean; version: string | null; mujoco: string | null };
  orthographic: boolean;
  toasts: Toast[];

  /** Tab click: opens that panel, or collapses the drawer if it is already showing. */
  toggleLeft: (panel: LeftPanel) => void;
  setLeftPanel: (panel: LeftPanel | null) => void;
  toggleRight: () => void;
  setRightOpen: (open: boolean) => void;
  setTool: (t: Tool) => void;
  openModal: (m: ModalState) => void;
  closeModal: () => void;
  setProjectName: (n: string) => void;
  setServer: (s: UiState['server']) => void;
  toggleOrtho: () => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  dismissToast: (id: number) => void;
}

let toastSeq = 0;

export const useUiStore = create<UiState>((set) => ({
  leftPanel: null,
  rightOpen: false,
  tool: 'select',
  modal: null,
  projectName: 'First Project',
  server: { online: false, version: null, mujoco: null },
  orthographic: false,
  toasts: [],

  toggleLeft: (panel) =>
    set((s) => {
      const next = s.leftPanel === panel ? null : panel;
      return {
        leftPanel: next,
        ...(next !== null && isNarrowViewport() ? { rightOpen: false } : {}),
      };
    }),
  setLeftPanel: (panel) =>
    set(() => ({
      leftPanel: panel,
      ...(panel !== null && isNarrowViewport() ? { rightOpen: false } : {}),
    })),
  toggleRight: () =>
    set((s) => {
      const next = !s.rightOpen;
      return {
        rightOpen: next,
        ...(next && isNarrowViewport() ? { leftPanel: null } : {}),
      };
    }),
  setRightOpen: (open) =>
    set(() => ({
      rightOpen: open,
      ...(open && isNarrowViewport() ? { leftPanel: null } : {}),
    })),
  setTool: (tool) => set({ tool }),
  openModal: (modal) => set({ modal }),
  closeModal: () => set({ modal: null }),
  setProjectName: (projectName) => set({ projectName }),
  setServer: (server) => set({ server }),
  toggleOrtho: () => set((s) => ({ orthographic: !s.orthographic })),
  toast: (text, tone = 'info') => {
    const id = ++toastSeq;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, tone, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'error' ? 7000 : 4000);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
