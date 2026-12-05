import { useEffect } from 'react';
import { findPart } from '../lib/assembly';
import { useAssemblyStore } from '../store/assemblyStore';
import { isExecuting, useBleStore } from '../store/bleStore';
import { useLabStore } from '../store/labStore';
import { useUiStore } from '../store/uiStore';

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);

/** Global WCAG-friendly keyboard shortcuts (PRD §7.3). */
export function useShortcuts() {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ui = useUiStore.getState();
      const ble = useBleStore.getState();

      // Emergency BLE Stop: Esc (when no modal is open) or Ctrl+.
      if ((e.key === 'Escape' && !ui.modal && (ble.status?.connected || isExecuting(ble.status))) || (e.ctrlKey && e.key === '.')) {
        e.preventDefault();
        void ble.stop();
        return;
      }

      if (ui.modal || isTyping(e.target)) return;

      const meta = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (meta && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) useAssemblyStore.getState().redo();
        else useAssemblyStore.getState().undo();
        return;
      }

      if (meta || e.altKey) return;

      // Space: Play / Pause simulation
      if (e.code === 'Space') {
        e.preventDefault();
        const lab = useLabStore.getState();
        const running = lab.snapshot?.state === 'running';
        void lab.control(running ? 'pause' : 'play');
        return;
      }

      // Build shortcuts
      const asm = useAssemblyStore.getState();
      if (key === 'q') ui.setTool('select');
      else if (key === 'w') ui.setTool('move');
      else if (key === 'e') ui.setTool('rotate');
      else if (key === 'r') ui.setTool('scale');
      else if (key === 's' && asm.selectedId) {
        e.preventDefault();
        ui.openModal({ type: 'snap' });
      } else if (key === 'd' && asm.selectedId) {
        const part = findPart(asm.assembly, asm.selectedId);
        if (part?.parent_id) {
          e.preventDefault();
          asm.detach(part.id);
        }
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && asm.selectedId) {
        e.preventDefault();
        asm.deletePart(asm.selectedId);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
