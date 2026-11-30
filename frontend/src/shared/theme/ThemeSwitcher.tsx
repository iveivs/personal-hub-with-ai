import { Button } from '../ui/Button';
import { nextTheme } from './theme';
import { useTheme } from './useTheme';

const labels = { system: 'Системная', light: 'Светлая', dark: 'Тёмная' } as const;

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return <Button size="sm" variant="ghost" aria-label={`Тема: ${labels[theme]}. Переключить`} title={`Тема: ${labels[theme]}`} onClick={() => setTheme(nextTheme(theme))}>🌓 <span aria-hidden="true">{labels[theme]}</span></Button>;
}
