import styles from './StackedBars.module.css';
export interface BarSeries { label: string; color: string; values: readonly (number | null)[] }
export function StackedBars({ labels, series, unit, title }: { labels: readonly string[]; series: readonly BarSeries[]; unit: string; title: string }) {
  const totals = labels.map((_,i) => series.reduce((sum,s) => sum + (s.values[i] ?? 0),0));
  const maximum = Math.max(1,...totals), top = Math.ceil(maximum / 4) * 4;
  const w = 640, h = 200, left = 38, right = 10, bottom = 26, height = h - bottom - 12, slot = (w-left-right)/Math.max(1,labels.length);
  const y = (v:number) => h-bottom-height*v/top;
  return <div className={styles.chart}>
    <svg viewBox="0 0 640 200" role="img" aria-label={title}>
      {[0,1,2,3,4].map(i => <g key={i}><line x1={left} y1={y(top*i/4)} x2={w-right} y2={y(top*i/4)} stroke="var(--border)" /><text x={left-6} y={y(top*i/4)+4} textAnchor="end">{top*i/4}</text></g>)}
      {labels.map((label,i) => { let sum=0; return <g key={i}>
        {series.map(s => {const v=s.values[i] ?? 0; const rect=<rect key={s.label} x={left+slot*i+slot*.2} y={y(sum+v)} width={slot*.6} height={height*v/top} rx="2" fill={s.color}><title>{label}: {s.label} {v.toFixed(1)} {unit}</title></rect>; sum+=v; return rect;})}
        <text x={left+slot*(i+.5)} y={h-7} textAnchor="middle">{label}</text>
      </g>;})}
    </svg>
    <div className={styles.legend}>{series.map(s => <span key={s.label}><i style={{background:s.color}} />{s.label}</span>)}</div>
    <details><summary>Данные графика</summary><div className={styles.table}><table><thead><tr><th>Дата</th>{series.map(s=><th key={s.label}>{s.label}, {unit}</th>)}</tr></thead><tbody>{labels.map((label,i)=><tr key={i}><td>{label}</td>{series.map(s=><td key={s.label}>{s.values[i] == null ? '—' : s.values[i]?.toFixed(1)}</td>)}</tr>)}</tbody></table></div></details>
  </div>;
}
