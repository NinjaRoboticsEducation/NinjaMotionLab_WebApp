import { useRef, type ChangeEvent } from 'react';
import { api, downloadFile, errorMessage } from '../../api/client';
import { selectCanRedo, selectCanUndo, useAssemblyStore } from '../../store/assemblyStore';
import { useBleStore } from '../../store/bleStore';
import { useLabStore } from '../../store/labStore';
import { useUiStore, type ConnectionState } from '../../store/uiStore';

export function Header() {
  const projectName = useUiStore((s) => s.projectName);
  const setProjectName = useUiStore((s) => s.setProjectName);
  const server = useUiStore((s) => s.server);
  const openModal = useUiStore((s) => s.openModal);
  const toast = useUiStore((s) => s.toast);

  const profiles = useLabStore((s) => s.profiles);
  const profileId = useLabStore((s) => s.profileId);
  const movements = useLabStore((s) => s.movements);
  const selectProfile = useLabStore((s) => s.selectProfile);
  const registerCustomProfile = useLabStore((s) => s.registerCustomProfile);
  const setSnapshot = useLabStore((s) => s.setSnapshot);

  const assembly = useAssemblyStore((s) => s.assembly);
  const resetAssembly = useAssemblyStore((s) => s.reset);
  const undo = useAssemblyStore((s) => s.undo);
  const redo = useAssemblyStore((s) => s.redo);
  const canUndo = useAssemblyStore(selectCanUndo);
  const canRedo = useAssemblyStore(selectCanRedo);

  const bleStatus = useBleStore((s) => s.status);
  const fileRef = useRef<HTMLInputElement>(null);

  const profile = profiles.find((p) => p.id === profileId);

  const isLinkLost = bleStatus?.execution_status === 'unknown_link_lost';
  let connState: ConnectionState = 'offline';
  let connLabel = 'Offline';
  if (isLinkLost) {
    connState = 'lost';
    connLabel = 'Unknown — Link Lost';
  } else if (bleStatus?.connected) {
    if (bleStatus.mode === 'mock') {
      connState = 'mock';
      connLabel = 'Mock Rehearsal';
    } else {
      connState = 'ble';
      connLabel = `BLE: ${bleStatus.device_name ?? 'Pi0'}`;
    }
  } else if (server.online) {
    connState = 'online';
    connLabel = 'Local Ready';
  }

  const onExportZip = async () => {
    try {
      const canvas = document.querySelector<HTMLCanvasElement>('.viewport canvas');
      const preview = canvas ? canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '') : null;
      const isCustom = profileId === 'custom_assembly';
      const blob = await api.exportPackage({
        project_name: projectName || 'project',
        profile_id: profileId,
        assembly: isCustom ? assembly : null,
        movement_ids: isCustom ? movements.filter((m) => m.origin === 'custom').map((m) => m.id) : null,
        preview_png_base64: preview,
      });
      const slug = (projectName || 'project').replace(/[^a-zA-Z0-9_-]+/g, '_');
      downloadFile(`${slug}.nml.zip`, blob, 'application/zip');
      toast(`Exported ${slug}.nml.zip.`, 'success');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };

  const onImportZip = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const res = await api.importPackage(file);
      setProjectName(res.project_name);
      resetAssembly(res.assembly);
      if (res.profile) {
        registerCustomProfile(res.profile);
      }
      if (res.status) {
        setSnapshot(res.status);
      }
      await selectProfile('custom_assembly');
      toast(`Imported project “${res.project_name}”.`, 'success');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };

  return (
    <header className="header">
      <div className="header__brand">
        <img className="header__logo" src="/icons/MotionLabLogo.png" alt="Ninja Motion Lab" width={30} height={30} />
        <span className="header__title">Ninja Motion Lab</span>
        {profile && <span className="header__profile">{profile.name}</span>}
      </div>

      <nav className="header__tools" aria-label="Project actions">
        <button type="button" className="nml-btn nml-btn--ghost" onClick={() => openModal({ type: 'confirmNew' })}>
          New
        </button>
        <button type="button" className="nml-btn nml-btn--ghost" onClick={() => fileRef.current?.click()}>
          Import <span className="label">.nml.zip</span>
        </button>
        <button type="button" className="nml-btn nml-btn--ghost" onClick={() => void onExportZip()}>
          Export <span className="label">.nml.zip</span>
        </button>
        <button type="button" className="nml-btn nml-btn--ghost" onClick={undo} disabled={!canUndo} title="Undo (Ctrl/Cmd+Z)">
          Undo
        </button>
        <button type="button" className="nml-btn nml-btn--ghost" onClick={redo} disabled={!canRedo} title="Redo (Ctrl/Cmd+Shift+Z)">
          Redo
        </button>
        <input ref={fileRef} type="file" accept=".zip,.nml.zip" hidden onChange={(e) => void onImportZip(e)} />
      </nav>

      <div className="header__right">
        <span className="header__project-label">Project</span>
        <input
          className="header__project"
          value={projectName}
          onChange={(e) => setProjectName(e.target.value)}
          aria-label="Project name"
        />
        <span className="status-pill" data-state={connState} role="status">
          {connLabel}
        </span>
      </div>
    </header>
  );
}
