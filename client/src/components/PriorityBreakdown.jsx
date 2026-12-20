const factors = [
  ['severity', 'Severity', 35],
  ['criticality', 'Criticality', 30],
  ['impact', 'Lab impact', 25],
  ['downtimeAge', 'Time down', 10]
];

export default function PriorityBreakdown({ explanation }) {
  if (!explanation?.factors) return null;
  const factorMap = Object.fromEntries(explanation.factors.map((factor) => [factor.key, factor]));

  return (
    <div className="priority-breakdown">
      {factors.map(([key, label, max]) => {
        const factor = factorMap[key];
        const percentage = factor ? Math.min(100, (factor.points / max) * 100) : 0;
        return (
          <div className="factor-row" key={key} title={factor?.reason}>
            <span className="factor-row__label">{label}</span>
            <span className="factor-row__track"><span style={{ width: `${percentage}%` }} /></span>
            <span className="factor-row__points">{factor?.points ?? 0}<small>/{max}</small></span>
          </div>
        );
      })}
      <p className="priority-breakdown__reason">{explanation.summary}</p>
    </div>
  );
}
