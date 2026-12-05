import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode } from 'react';
import type { EvidenceState } from '../../api/types';
import { TriangleIcon } from './icons';

/* ---- IconTile: 69×69 PNG tile used by Add Part / Edit Part grids -------- */
export function IconTile({
  icon,
  label,
  onClick,
  pressed,
  disabled,
  shortcut,
  highlight,
}: {
  icon: string;
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  shortcut?: string;
  highlight?: boolean;
}) {
  return (
    <button
      type="button"
      className={`nml-tile${highlight ? ' is-tutorial-target' : ''}`}
      onClick={onClick}
      aria-pressed={pressed}
      disabled={disabled}
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={shortcut ? `${label} (${shortcut})` : label}
    >
      <img src={`/icons/${icon}`} alt="" width={69} height={69} draggable={false} />
    </button>
  );
}

/* ---- EdgeTab: vertical rotated drawer tab -------------------------------- */
export function EdgeTab({
  label,
  expanded,
  controls,
  onClick,
  side,
  highlight,
}: {
  label: string;
  expanded: boolean;
  controls: string;
  onClick: () => void;
  side: 'left' | 'right';
  highlight?: boolean;
}) {
  // Arrow points the way the drawer will move: left-drawer open → ◀ (collapse), closed → ▶.
  const pointsLeft = side === 'left' ? expanded : !expanded;
  return (
    <button
      type="button"
      className={`edge-tab${highlight ? ' is-tutorial-target' : ''}`}
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onClick}
    >
      <TriangleIcon style={{ rotate: pointsLeft ? '0deg' : '180deg' }} />
      {label}
    </button>
  );
}

/* ---- UnitField: right-aligned label | light input | unit ------------------ */
export function UnitField({
  label,
  unit,
  error,
  ...input
}: { label: string; unit?: string; error?: string | null } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const errId = `${id}-err`;
  return (
    <div className="nml-field">
      <label htmlFor={id}>{label}:</label>
      <input
        id={id}
        className={`nml-input nml-input--light${input.type === 'number' ? ' nml-input--num' : ''}`}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errId : undefined}
        {...input}
      />
      <span className="nml-field__unit">{unit}</span>
      {error && (
        <span id={errId} className="nml-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/* ---- Evidence badges (Four-Tier Evidence Model) -------------------------- */
export function EvidenceBadges({ evidence }: { evidence?: EvidenceState | null }) {
  const contractOk = !!evidence?.contract_checked;
  const simTested = !!evidence?.simulation_tested;
  const simPassed = evidence?.simulation_passed === true;
  const simFailed = simTested && evidence?.simulation_passed === false;
  const physOk = !!evidence?.physically_validated;
  const deployedOk = !!evidence?.deployed;

  const simTone = simPassed ? 'ok' : simFailed ? 'bad' : simTested ? 'warn' : undefined;
  const simSymbol = simPassed ? '✓' : simFailed ? '✗' : simTested ? '!' : '○';
  const simText = simPassed ? 'passed' : simFailed ? 'failed' : simTested ? 'tested' : 'untested';
  const simTitle = simPassed
    ? 'Bounded physics simulation completed and passed stability criteria'
    : simFailed
      ? 'Physics simulation completed but failed stability checks (e.g. fell over)'
      : simTested
        ? 'Physics simulation completed'
        : 'Not yet simulated';

  const items = [
    {
      key: 'contract',
      label: 'Contract',
      text: contractOk ? 'checked' : 'unchecked',
      tone: contractOk ? 'ok' : undefined,
      symbol: contractOk ? '✓' : '○',
      title: contractOk ? 'Assembly and movement contracts verified' : 'Contract not checked',
    },
    {
      key: 'sim',
      label: 'Sim',
      text: simText,
      tone: simTone,
      symbol: simSymbol,
      title: simTitle,
    },
    {
      key: 'physical',
      label: 'Physical',
      text: physOk ? 'validated' : 'unvalidated',
      tone: physOk ? 'ok' : undefined,
      symbol: physOk ? '✓' : '○',
      title: physOk ? 'Physically validated on real hardware' : 'Not yet physically validated',
    },
    {
      key: 'deployed',
      label: 'Deployed',
      text: deployedOk ? 'yes' : 'no',
      tone: deployedOk ? 'ok' : undefined,
      symbol: deployedOk ? '✓' : '○',
      title: deployedOk ? 'Acknowledged by real BLE Pi0 hardware' : 'Not deployed to real hardware',
    },
  ];

  return (
    <ul className="evidence" aria-label="Evidence" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
      {items.map((t) => (
        <li key={t.key}>
          <span className="nml-badge" data-tone={t.tone} title={t.title}>
            <span aria-hidden="true">{t.symbol}</span>
            {t.label}: {t.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---- LogBox: sunken auto-scrolling log ----------------------------------- */
export function LogBox({ lines, label, className = '' }: { lines: string[]; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines]);
  return (
    <div
      ref={ref}
      className={`nml-sunken nml-scroll ${className}`}
      role="log"
      aria-label={label}
      aria-live="polite"
      tabIndex={0}
    >
      <p className="nml-log">{lines.join('\n')}</p>
    </div>
  );
}

/* ---- FolderTabs: Pose | Result style tabs -------------------------------- */
export function FolderTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  idBase,
}: {
  tabs: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
  idBase: string;
}) {
  const move = (dir: 1 | -1) => {
    const i = tabs.findIndex((t) => t.id === value);
    const next = tabs[(i + dir + tabs.length) % tabs.length];
    onChange(next.id);
    document.getElementById(`${idBase}-tab-${next.id}`)?.focus();
  };
  return (
    <div className="nml-folder-tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          id={`${idBase}-tab-${t.id}`}
          type="button"
          role="tab"
          aria-selected={t.id === value}
          aria-controls={`${idBase}-panel-${t.id}`}
          tabIndex={t.id === value ? 0 : -1}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') move(1);
            if (e.key === 'ArrowLeft') move(-1);
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const id = useId();
  return (
    <section className="panel__section" aria-labelledby={id}>
      <div className="panel__row panel__row--between">
        <h2 id={id} className="panel__title">
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </section>
  );
}
