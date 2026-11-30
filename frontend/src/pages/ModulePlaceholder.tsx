import { EmptyState } from '../shared/ui/EmptyState';
import { PageHeading } from '../shared/ui/PageHeading';

export function ModulePlaceholder({ label, icon, server=false }: { label: string; icon: string; server?:boolean }) {
  return (
    <section>
      <PageHeading title={label} icon={icon} />
      <EmptyState icon={icon}>{server?'Этот модуль ещё не подключён к серверному режиму. Локальные записи не загружаются.':'Модуль ещё не перенесён. Данные в действующей версии не изменены.'}</EmptyState>
    </section>
  );
}
