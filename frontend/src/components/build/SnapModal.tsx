import { useId, useMemo, useState } from 'react';
import { useTutorialGuidance } from '../../hooks/useActiveTutorialTarget';
import { allParts, findPart, partLabel, siteNames, subtreeIds } from '../../lib/assembly';
import { useAssemblyStore } from '../../store/assemblyStore';
import { Modal } from '../ui/Modal';

const prettySite = (parentId: string, site: string) => site.slice(parentId.length + 1).replace(/_/g, ' ');

/** Snap To: attach the selected part to a site on another part. */
export function SnapModal({ onClose }: { onClose: () => void }) {
  const assembly = useAssemblyStore((s) => s.assembly);
  const selectedId = useAssemblyStore((s) => s.selectedId);
  const snapTo = useAssemblyStore((s) => s.snapTo);
  const { guidance } = useTutorialGuidance();
  const child = findPart(assembly, selectedId);
  const candidates = useMemo(() => {
    if (!child) return [];
    const blocked = subtreeIds(assembly, child.id);
    return allParts(assembly).filter((p) => !blocked.has(p.id));
  }, [assembly, child]);

  const guide =
    guidance.snap && child && guidance.snap.childId === child.id && candidates.some((c) => c.id === guidance.snap?.parentId)
      ? guidance.snap
      : null;

  const [parentId, setParentId] = useState(child?.parent_id ?? candidates[0]?.id ?? '');
  const parent = findPart(assembly, parentId);
  const sites = parent ? siteNames(parent) : [];
  const [site, setSite] = useState(child?.attach_site ?? '');
  const activeSite = sites.includes(site) ? site : (sites[0] ?? '');
  const [error, setError] = useState<string | null>(null);
  const pId = useId();
  const sId = useId();

  const submit = () => {
    if (!child) return;
    try {
      snapTo(child.id, parentId, activeSite);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
  };

  return (
    <Modal open title="Snap To" onClose={onClose} onSubmit={submit} okDisabled={!child || !parent}>
      {!child ? (
        <p>Select a part in the viewport or the Part list first.</p>
      ) : candidates.length === 0 ? (
        <p>Add another part to snap “{child.id}” onto.</p>
      ) : (
        <>
          {guide && (
            <div className="tutorial-helper">
              <div className="tutorial-helper__text">
                <strong>Tutorial: {guide.label}</strong>
                <span>
                  {guide.parentId} → {prettySite(guide.parentId, guide.site)}
                </span>
              </div>
              <button
                type="button"
                className="nml-btn nml-btn--sm"
                onClick={() => {
                  setParentId(guide.parentId);
                  setSite(guide.site);
                }}
              >
                Select Site
              </button>
            </div>
          )}
          <p className="nml-modal__hint">
            Attach <strong>{partLabel(child)}</strong> to a mount site. It moves with its parent from now on.
          </p>
          <div className="nml-field">
            <label htmlFor={pId}>Parent:</label>
            <select id={pId} className="nml-input nml-input--light" value={parentId} onChange={(e) => setParentId(e.target.value)} autoFocus>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {partLabel(p)}
                </option>
              ))}
            </select>
            <span />
          </div>
          <div className="nml-field">
            <label htmlFor={sId}>Site:</label>
            <select id={sId} className="nml-input nml-input--light" value={activeSite} onChange={(e) => setSite(e.target.value)}>
              {sites.map((s) => (
                <option key={s} value={s}>
                  {prettySite(parentId, s)}
                </option>
              ))}
            </select>
            <span />
          </div>
        </>
      )}
      {error && (
        <p className="nml-modal__error" role="alert">
          {error}
        </p>
      )}
    </Modal>
  );
}
