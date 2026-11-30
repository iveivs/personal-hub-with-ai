import { Button } from '../../shared/ui/Button';
import styles from './QuickCapturePreview.module.css';

// Intentionally unavailable until the inbox module is migrated.
export function QuickCapturePreview() {
  return (
    <div>
      <div className={styles.capture}>
        <input disabled placeholder="Что у тебя в голове? Запиши и нажми Enter…" aria-label="Быстрый ввод во Входящие (пока недоступен)" />
        <Button disabled variant="primary">Во Входящие</Button>
      </div>
      <p className={styles.hint}>Быстрый ввод будет доступен после переноса «Входящих».</p>
    </div>
  );
}
