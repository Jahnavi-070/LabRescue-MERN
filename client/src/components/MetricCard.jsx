import Icon from './Icon.jsx';

export default function MetricCard({ label, value, note, icon, tone = 'teal' }) {
  return (
    <article className={`metric-card metric-card--${tone}`}>
      <div className="metric-card__top">
        <span>{label}</span>
        <span className="metric-card__icon"><Icon name={icon} size={19} /></span>
      </div>
      <strong className="metric-card__value">{value}</strong>
      <span className="metric-card__note">{note}</span>
    </article>
  );
}
