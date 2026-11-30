import type { ButtonHTMLAttributes } from 'react';
import styles from './Button.module.css';

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'default' | 'primary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
};

export function Button({ variant = 'default', size = 'md', type = 'button', className = '', ...props }: ButtonProps) {
  return <button type={type} className={[styles.button, styles[variant], size === 'sm' ? styles.small : '', className].filter(Boolean).join(' ')} {...props} />;
}
