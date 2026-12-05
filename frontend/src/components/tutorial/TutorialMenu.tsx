import { useEffect, useRef, useState } from 'react';
import { TUTORIAL_TRACK_META } from '../../lib/demoTutorials';
import type { TutorialTrack } from '../../lib/spiderTutorial';
import { useTutorialStore } from '../../store/tutorialStore';

const TRACK_ORDER: TutorialTrack[] = ['build', 'movements', 'physical_test'];

export function TutorialMenu() {
  const visible = useTutorialStore((s) => s.visible);
  const activeTrack = useTutorialStore((s) => s.track);
  const startTrack = useTutorialStore((s) => s.startTrack);
  const closeTutorial = useTutorialStore((s) => s.closeTutorial);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 50, left: 0 });
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const updateCoords = () => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 276;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setCoords({ top: Math.round(rect.bottom + 4), left: Math.round(left) });
  };

  const toggle = () => {
    if (!open) {
      updateCoords();
      setOpen(true);
    } else {
      setOpen(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btnRef.current?.focus();
      }
    };
    const onResize = () => updateCoords();
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const chooseTrack = (track: TutorialTrack) => {
    setOpen(false);
    void startTrack(track, false);
  };

  const exitDemo = () => {
    setOpen(false);
    void closeTutorial();
  };

  return (
    <div className="tutorial-menu">
      <button
        ref={btnRef}
        type="button"
        className={`nml-btn nml-btn--ghost tutorial-menu__trigger${visible ? ' is-active' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
        title="Interactive Tutorials (Build, Movements, Physical Test)"
      >
        <span>Tutorial</span>
        <span className="tutorial-menu__caret" aria-hidden="true">
          ▾
        </span>
      </button>

      {open && (
        <div
          ref={menuRef}
          className="tutorial-menu__popover"
          role="menu"
          aria-label="Tutorial demos"
          style={{ top: coords.top, left: coords.left }}
        >
          <div className="tutorial-menu__header">
            <span>Interactive Demos · Pi0 Spider Custom</span>
          </div>
          {TRACK_ORDER.map((id) => {
            const meta = TUTORIAL_TRACK_META[id];
            const isCurrent = visible && activeTrack === id;
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                className="tutorial-menu__item"
                data-active={isCurrent || undefined}
                onClick={() => chooseTrack(id)}
              >
                <span className="tutorial-menu__item-title">
                  {meta.label}
                  {isCurrent && <span className="tutorial-menu__active-tag">Active</span>}
                </span>
                <span className="tutorial-menu__item-desc">{meta.shortDesc}</span>
              </button>
            );
          })}
          {visible && (
            <>
              <div className="tutorial-menu__divider" role="separator" />
              <button
                type="button"
                role="menuitem"
                className="tutorial-menu__item tutorial-menu__item--exit"
                onClick={exitDemo}
              >
                <span className="tutorial-menu__item-title">Exit Demo &amp; Restore Workspace</span>
                <span className="tutorial-menu__item-desc">
                  Clears isolated demo data and returns to your regular Robot Profiles
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
