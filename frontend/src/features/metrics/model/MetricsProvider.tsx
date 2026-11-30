import { createContext, useContext, type ReactNode } from 'react';
import { usePreviewStorage } from '../../../shared/lib/previewStorage';
import { emptyMetrics, isMetricsData, patchMetric, type DailyMetric, type MetricsData } from './metrics';
interface State { data: MetricsData; error: string; patch(day: string, value: Partial<DailyMetric>): boolean|Promise<boolean> }
export const Context = createContext<State | null>(null);
export function MetricsProvider({ children }: { children: ReactNode }) {
  const {data,error,update} = usePreviewStorage('personalhub.react.preview.metrics.v1',emptyMetrics,isMetricsData);
  return <Context.Provider value={{data,error,patch:(day,value) => update(current => patchMetric(current,day,value))}}>{children}</Context.Provider>;
}
export function useMetrics() { const state = useContext(Context); if (!state) throw new Error('MetricsProvider required'); return state; }
