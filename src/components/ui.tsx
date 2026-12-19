import { useEffect, useId, useRef, useState, type ReactNode, type ButtonHTMLAttributes } from 'react';
import { ChevronDown, X } from 'lucide-react';
import type { Lesson } from '@/lib/studio';

export type Update = (patch: Partial<Lesson>, options?: { group?: string; line?: number }) => void;
export type Notify = (text: string, error?: boolean) => void;

export function GeminiMark({ size = 20 }: { size?: number }) {
  const id = useId();
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <defs><linearGradient id={id} x1="4" y1="21" x2="17" y2="2" gradientUnits="userSpaceOnUse">
      <stop stopColor="#29b8fa"/><stop offset=".36" stopColor="#4285f4"/><stop offset=".66" stopColor="#9265f5"/><stop offset="1" stopColor="#f06cac"/>
    </linearGradient></defs>
    <path d="M12.65 1.29C13.96 7.23 16.77 10.04 22.71 11.35C23.45 11.52 23.45 12.48 22.71 12.65C16.77 13.96 13.96 16.77 12.65 22.71C12.48 23.45 11.52 23.45 11.35 22.71C10.04 16.77 7.23 13.96 1.29 12.65C.55 12.48.55 11.52 1.29 11.35C7.23 10.04 10.04 7.23 11.35 1.29C11.52.55 12.48.55 12.65 1.29Z" fill={`url(#${id})`}/>
  </svg>;
}

export function IconButton({ label, className = '', children, ...rest }: { label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={`icon-button ${className}`} aria-label={label} title={label} {...rest}>{children}</button>;
}

export function Toggle({ label, checked, set }: { label: string; checked: boolean; set: (value: boolean) => void }) {
  return <button type="button" role="switch" aria-label={label} aria-checked={checked} className="toggle" onClick={() => set(!checked)}><span /></button>;
}

export function Range({ value, onChange, label, min, max, step, className = '' }: {
  value: number; onChange: (value: number) => void; label: string; min: number; max: number; step: number; className?: string;
}) {
  const progress = 100 * (value - min) / (max - min || 1);
  return <input className={`slider ${className}`} type="range" min={min} max={max} step={step} value={value} aria-label={label}
    onChange={(event) => onChange(Number(event.currentTarget.value))}
    style={{ background: `linear-gradient(to right, var(--primary) 0% ${progress}%, var(--slider-base) ${progress}% 100%)` }} />;
}

export function Select<T extends string>({ label, value, options, select, className = '', children, display }: {
  label: string; value: T; options: readonly T[]; select: (value: T) => void; className?: string;
  children?: ReactNode; display?: (value: T, index: number) => string;
}) {
  return <div className={`select ${className}`}>
    {children}
    <select aria-label={label} value={value} onChange={(event) => select(event.target.value as T)}>
      {options.map((option, index) => <option key={option} value={option}>{display?.(option, index) ?? option}</option>)}
    </select>
    <ChevronDown size={16} aria-hidden="true" />
  </div>;
}

export function Popover({ label, trigger, children, className = '', buttonClass = '' }: {
  label: string; trigger: ReactNode; children: (close: () => void) => ReactNode; className?: string; buttonClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => { if (!ref.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return <div ref={ref} className={`popover ${className}`}>
    <button type="button" ref={triggerRef} className={buttonClass} aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen(!open)}>{trigger}</button>
    {open && <div className="popover-content">{children(() => setOpen(false))}</div>}
  </div>;
}

export function Modal({ title, icon, children, close, className = '' }: {
  title: string; icon?: ReactNode; children: ReactNode; close: () => void; className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} className={`modal ${className}`} aria-labelledby={id}
    onCancel={(event) => { event.preventDefault(); close(); }}
    onMouseDown={(event) => { if (event.target === ref.current) close(); }}>
    <div className="modal-inner">
      <header className="modal-header"><h2 id={id}>{icon}{title}</h2><IconButton label="Close dialog" onClick={close}><X size={21} /></IconButton></header>
      {children}
    </div>
  </dialog>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><div className="field-name">{label}</div>{children}</div>;
}
