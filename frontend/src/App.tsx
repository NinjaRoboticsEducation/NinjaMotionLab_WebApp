import type { CSSProperties } from 'react';
import { api, errorMessage } from './api/client';
import { BuildPanel } from './components/build/BuildPanel';
import { PrimitiveModal } from './components/build/PrimitiveModal';
import { ServoModal } from './components/build/ServoModal';
import { SnapModal } from './components/build/SnapModal';
import { Header } from './components/layout/Header';
import { Toasts } from './components/layout/Toasts';
import { ExportPi0Modal } from './components/movements/ExportPi0Modal';
import { KeyframeModal } from './components/movements/KeyframeModal';
import { MovementsPanel } from './components/movements/MovementsPanel';
import { OpenMovementModal } from './components/movements/OpenMovementModal';
import { ConfirmRunModal, SaveActionModal } from './components/simulate/BleModals';
import { RightPanel } from './components/simulate/RightPanel';
import { SpiderTutorialDeck } from './components/tutorial/SpiderTutorialDeck';
import { Modal } from './components/ui/Modal';
import { EdgeTab } from './components/ui/primitives';
import { Viewport } from './components/viewport/Viewport';
import { useTutorialGuidance } from './hooks/useActiveTutorialTarget';
import { useShortcuts } from './hooks/useShortcuts';
import { useSimSocket } from './hooks/useSimSocket';
import { useAssemblyStore } from './store/assemblyStore';
import { useLabStore } from './store/labStore';
import { useUiStore } from './store/uiStore';

export function App() {
  useSimSocket();
  useShortcuts();

  const leftPanel = useUiStore((s) => s.leftPanel);
  const toggleLeft = useUiStore((s) => s.toggleLeft);
  const rightOpen = useUiStore((s) => s.rightOpen);
  const toggleRight = useUiStore((s) => s.toggleRight);
  const modal = useUiStore((s) => s.modal);
  const closeModal = useUiStore((s) => s.closeModal);
  const setProjectName = useUiStore((s) => s.setProjectName);
  const toast = useUiStore((s) => s.toast);
  const resetAssembly = useAssemblyStore((s) => s.reset);
  const { activeTarget } = useTutorialGuidance();

  const leftOpen = leftPanel !== null;
  const workspaceStyle = {
    '--left-offset': leftOpen ? 'var(--nml-drawer-w)' : '0px',
    '--right-offset': rightOpen ? 'var(--nml-drawer-w)' : '0px',
  } as CSSProperties;

  return (
    <div className="app">
      <Header />

      <main className="workspace" style={workspaceStyle}>
        <Viewport />
        <SpiderTutorialDeck />

        {/* Left collapsible drawer: Build (Assembly) & Movements */}
        <aside className="drawer drawer--left" data-open={leftOpen} aria-label="Builder and Movements">
          <div id="nml-left-build" className="drawer__panel nml-scroll" hidden={leftPanel !== 'build'}>
            <BuildPanel />
          </div>
          <div id="nml-left-movements" className="drawer__panel nml-scroll" hidden={leftPanel !== 'movements'}>
            <MovementsPanel />
          </div>
          <div className="drawer__tabs">
            <EdgeTab
              side="left"
              label="Build"
              expanded={leftPanel === 'build'}
              controls="nml-left-build"
              highlight={activeTarget === 'build-tab'}
              onClick={() => toggleLeft('build')}
            />
            <EdgeTab
              side="left"
              label="Movements"
              expanded={leftPanel === 'movements'}
              controls="nml-left-movements"
              highlight={activeTarget === 'movements-tab'}
              onClick={() => toggleLeft('movements')}
            />
          </div>
        </aside>

        {/* Right collapsible drawer: Simulate & Physical Test */}
        <aside className="drawer drawer--right" data-open={rightOpen} aria-label="Simulate and Physical Test">
          <div id="nml-right-panel" className="drawer__panel nml-scroll" hidden={!rightOpen}>
            <RightPanel />
          </div>
          <div className="drawer__tabs">
            <EdgeTab
              side="right"
              label="Physical Test"
              expanded={rightOpen}
              controls="nml-right-panel"
              highlight={activeTarget === 'right-tab'}
              onClick={toggleRight}
            />
          </div>
        </aside>
      </main>

      {/* Active modal */}
      {modal?.type === 'primitive' && <PrimitiveModal kind={modal.kind} onClose={closeModal} />}
      {modal?.type === 'servo' && <ServoModal model={modal.model} onClose={closeModal} />}
      {modal?.type === 'snap' && <SnapModal onClose={closeModal} />}
      {modal?.type === 'openMovement' && <OpenMovementModal onClose={closeModal} />}
      {modal?.type === 'keyframes' && <KeyframeModal onClose={closeModal} />}
      {modal?.type === 'exportPi0' && <ExportPi0Modal onClose={closeModal} />}
      {modal?.type === 'confirmRun' && <ConfirmRunModal onClose={closeModal} />}
      {modal?.type === 'saveAction' && <SaveActionModal onClose={closeModal} />}
      {modal?.type === 'confirmNew' && (
        <Modal
          open
          title="New Project"
          onClose={closeModal}
          okLabel="Create New"
          onSubmit={async () => {
            try {
              const res = await api.projectNew('First Project');
              resetAssembly();
              setProjectName(res.project_name || 'First Project');
              useLabStore.setState({ profiles: res.profiles });
              useLabStore.getState().setSnapshot(res.status);
              await useLabStore
                .getState()
                .selectProfile(res.status.profile_id || 'pi0_spider', res.status.movement_id, { syncProjectName: false });
              toast('Started a new project.', 'info');
            } catch (e) {
              resetAssembly();
              setProjectName('First Project');
              toast(`Reset local workspace (${errorMessage(e)}).`, 'info');
            }
          }}
        >
          <p>Start a new project? Unsaved edits in the current assembly will be cleared.</p>
        </Modal>
      )}

      <Toasts />
    </div>
  );
}

export default App;
