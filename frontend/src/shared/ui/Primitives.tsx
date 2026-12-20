import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { useId } from 'react';
import ui from './Primitives.module.css';

export function Panel({ className = '', ...props }: ComponentPropsWithoutRef<'section'>) {
  return <section {...props} className={[ui.panel, className].filter(Boolean).join(' ')} />;
}
export function Stack({ className = '', ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div {...props} className={[ui.stack, className].filter(Boolean).join(' ')} />;
}
export function Actions({ className = '', ...props }: ComponentPropsWithoutRef<'div'>) {
  return <div {...props} className={[ui.actions, className].filter(Boolean).join(' ')} />;
}
type FieldProps = { label: string; hint?: string; error?: string; children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode };
export function Field({ label, hint, error, children }: FieldProps) {
  const id = useId();
  const description = [hint && id + '-hint', error && id + '-error'].filter(Boolean).join(' ') || undefined;
  return <div className={ui.field}><label htmlFor={id}>{label}</label>{children({ id, 'aria-describedby': description, 'aria-invalid': error ? true : undefined })}{hint && <span id={id + '-hint'} className={ui.hint}>{hint}</span>}{error && <span id={id + '-error'} className={ui.error}>{error}</span>}</div>;
}
export function TextInput({ className = '', ...props }: ComponentPropsWithoutRef<'input'>) {
  return <input {...props} className={[ui.control, className].filter(Boolean).join(' ')} />;
}
export function Select({ className = '', ...props }: ComponentPropsWithoutRef<'select'>) {
  return <select {...props} className={[ui.control, className].filter(Boolean).join(' ')} />;
}
export function TextArea({ className = '', ...props }: ComponentPropsWithoutRef<'textarea'>) {
  return <textarea {...props} className={[ui.control, className].filter(Boolean).join(' ')} />;
}
export function Checkbox({ label, ...props }: Omit<ComponentPropsWithoutRef<'input'>, 'type'> & { label: string }) {
  return <label className={ui.toggle}><input {...props} type="checkbox" />{label}</label>;
}
export function Notice({ tone = 'info', children }: { tone?: 'info' | 'success' | 'warning' | 'failure'; children: ReactNode }) {
  return <div role={tone === 'failure' ? 'alert' : 'status'} className={[ui.notice, tone === 'info' ? '' : ui[tone]].filter(Boolean).join(' ')}>{children}</div>;
}
export function LoadingState({ children = 'Загрузка…' }: { children?: ReactNode }) {
  return <div role="status" className={ui.hint}>{children}</div>;
}
export function DataTable({ className = '', ...props }: ComponentPropsWithoutRef<'table'>) {
  return <div className={ui.tableWrap} tabIndex={0} role="region" aria-label="Таблица"><table {...props} className={[ui.table, className].filter(Boolean).join(' ')} /></div>;
}
