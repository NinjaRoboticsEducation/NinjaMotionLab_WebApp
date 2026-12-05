import { useMemo } from 'react';
import { getStepsForTrack } from '../lib/demoTutorials';
import type {
  TutorialEvalContext,
  TutorialModalGuidance,
  TutorialTargetId,
  TutorialTrack,
} from '../lib/spiderTutorial';
import { useAssemblyStore } from '../store/assemblyStore';
import { useBleStore } from '../store/bleStore';
import { useLabStore } from '../store/labStore';
import { useTutorialStore } from '../store/tutorialStore';
import { useUiStore } from '../store/uiStore';

export function useTutorialEvalContext(): TutorialEvalContext {
  const assembly = useAssemblyStore((s) => s.assembly);
  const selectedId = useAssemblyStore((s) => s.selectedId);
  const leftPanel = useUiStore((s) => s.leftPanel);
  const rightOpen = useUiStore((s) => s.rightOpen);
  const modal = useUiStore((s) => s.modal);

  const profileId = useLabStore((s) => s.profileId);
  const simMode = useLabStore((s) => s.simMode);
  const snapshot = useLabStore((s) => s.snapshot);
  const movements = useLabStore((s) => s.movements);
  const movementId = useLabStore((s) => s.movementId);
  const previewTargets = useLabStore((s) => s.previewTargets);

  const bleStatus = useBleStore((s) => s.status);
  const bleDevices = useBleStore((s) => s.devices);
  const bleDeviceId = useBleStore((s) => s.deviceId);
  const bleMirror = useBleStore((s) => s.mirror);
  const bleChat = useBleStore((s) => s.chat);

  const compiledOk = useTutorialStore((s) => s.compiledOk);
  const inspectedTool = useTutorialStore((s) => s.inspectedTool);
  const diagTab = useTutorialStore((s) => s.diagTab);
  const mvPoseTested = useTutorialStore((s) => s.mvPoseTested);
  const mvPreviewPlayed = useTutorialStore((s) => s.mvPreviewPlayed);
  const mvPhysicsPlayed = useTutorialStore((s) => s.mvPhysicsPlayed);
  const mvExportOpened = useTutorialStore((s) => s.mvExportOpened);
  const ptReviewed = useTutorialStore((s) => s.ptReviewed);
  const ptMirrorSent = useTutorialStore((s) => s.ptMirrorSent);
  const ptRunDone = useTutorialStore((s) => s.ptRunDone);
  const ptStopDone = useTutorialStore((s) => s.ptStopDone);
  const ptSavedAction = useTutorialStore((s) => s.ptSavedAction);
  const ptChatSent = useTutorialStore((s) => s.ptChatSent);
  const ptDisconnected = useTutorialStore((s) => s.ptDisconnected);

  return useMemo(
    () => ({
      assembly,
      selectedId,
      leftPanel,
      rightOpen,
      profileId,
      compiledOk,
      inspectedTool,
      simMode,
      snapshot,
      movements,
      movementId,
      previewTargets,
      modalType: modal?.type ?? null,
      diagTab,
      mvPoseTested,
      mvPreviewPlayed,
      mvPhysicsPlayed,
      mvExportOpened,
      bleStatus,
      bleDevices,
      bleDeviceId,
      bleMirror,
      bleChatCount: bleChat.length,
      ptReviewed,
      ptMirrorSent,
      ptRunDone,
      ptStopDone,
      ptSavedAction,
      ptChatSent,
      ptDisconnected,
    }),
    [
      assembly,
      selectedId,
      leftPanel,
      rightOpen,
      profileId,
      compiledOk,
      inspectedTool,
      simMode,
      snapshot,
      movements,
      movementId,
      previewTargets,
      modal?.type,
      diagTab,
      mvPoseTested,
      mvPreviewPlayed,
      mvPhysicsPlayed,
      mvExportOpened,
      bleStatus,
      bleDevices,
      bleDeviceId,
      bleMirror,
      bleChat.length,
      ptReviewed,
      ptMirrorSent,
      ptRunDone,
      ptStopDone,
      ptSavedAction,
      ptChatSent,
      ptDisconnected,
    ],
  );
}

export function useTutorialGuidance(): {
  active: boolean;
  track: TutorialTrack;
  stepIndex: number;
  activeTarget: TutorialTargetId | null;
  guidance: TutorialModalGuidance;
} {
  const visible = useTutorialStore((s) => s.visible);
  const track = useTutorialStore((s) => s.track);
  const mode = useTutorialStore((s) => s.mode);
  const stepIndex = useTutorialStore((s) => s.stepIndex);
  const ctx = useTutorialEvalContext();

  const active = visible && mode === 'active';

  return useMemo(() => {
    if (!active) {
      return { active: false, track, stepIndex, activeTarget: null, guidance: {} };
    }
    const steps = getStepsForTrack(track);
    const step = steps[stepIndex] ?? steps[0];
    return {
      active: true,
      track,
      stepIndex,
      activeTarget: step.getActiveTarget(ctx),
      guidance: step.getGuidance(ctx),
    };
  }, [active, track, stepIndex, ctx]);
}
