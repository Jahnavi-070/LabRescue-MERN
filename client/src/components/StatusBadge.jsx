const labels = {
  operational: 'Operational',
  under_repair: 'Under repair',
  retired: 'Retired',
  reported: 'Reported',
  acknowledged: 'Acknowledged',
  in_progress: 'In progress',
  resolved: 'Resolved',
  closed: 'Closed',
  high: 'High priority',
  medium: 'Medium priority',
  low: 'Low priority'
};

export default function StatusBadge({ value }) {
  return (
    <span className={`badge badge--${value}`}>
      <span className="badge__dot" />
      {labels[value] || value}
    </span>
  );
}
