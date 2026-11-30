import { EmptyState } from '../shared/ui/EmptyState';
import { PageHeading } from '../shared/ui/PageHeading';

export function ModulePlaceholder({ label, icon }: { label: string; icon: string }) {
  return (
    <section>
      <PageHeading title={label} icon={icon} />
      <EmptyState icon={icon}>Модуль ещё не перенесён. Данные в действующей версии не изменены.</EmptyState>
    </section>
  );
}
