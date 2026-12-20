import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import MetricCard from '../../components/MetricCard.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/PageState.jsx';
import PriorityBreakdown from '../../components/PriorityBreakdown.jsx';
import RecordScopeNote from '../../components/RecordScopeNote.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { apiRequest, queryString } from '../../services/api.js';
import { formatHours, formatNumber } from '../../services/format.js';
import { defaultDashboardRange } from '../../services/dateRange.js';

const equipmentStatuses = [
  ['operational', 'Operational'],
  ['underRepair', 'Under repair'],
  ['retired', 'Retired']
];

function BarRow({ label, value, max, color = 'teal', suffix = '' }) {
  const width = max > 0 ? Math.max(value > 0 ? 3 : 0, (value / max) * 100) : 0;
  return (
    <div className="bar-row">
      <div className="bar-row__label"><span>{label}</span><strong>{formatNumber(value, 1)}{suffix}</strong></div>
      <div aria-label={`${label}: ${formatNumber(value, 1)}${suffix}`} className={`bar-track bar-track--${color}`}>
        <span style={{ width: `${Math.min(width, 100)}%` }} />
      </div>
    </div>
  );
}

export default function DashboardPage({ onNavigate }) {
  const [data, setData] = useState(null);
  const [faults, setFaults] = useState([]);
  const [equipment, setEquipment] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const range = defaultDashboardRange();
      const from = new Date(`${range.from}T00:00:00`).toISOString();
      const to = new Date(`${range.to}T23:59:59.999`).toISOString();
      const [summaryResult, faultResult, equipmentResult] = await Promise.all([
        apiRequest(`/analytics/summary${queryString({ from, to })}`),
        apiRequest('/faults?limit=100'),
        apiRequest('/equipment?limit=100')
      ]);
      setData(summaryResult.item);
      setFaults(faultResult.items);
      setEquipment(equipmentResult.items);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  if (loading) return <LoadingState label="Loading your laboratory overview" />;
  if (error) return <ErrorState message={error} onRetry={load} />;
  if (!data) return <EmptyState title="No dashboard data" message="Try refreshing the dashboard." />;

  const priorityCounts = data.priorityDistribution || { high: 0, medium: 0, low: 0 };
  const maxPriority = Math.max(1, ...Object.values(priorityCounts));
  const maxEquipment = Math.max(1, ...equipmentStatuses.map(([key]) => data.equipment[key] || 0));
  const longDowntimes = [...faults]
    .filter((fault) => fault.active)
    .sort((a, b) => b.downtimeHours - a.downtimeHours)
    .slice(0, 4);

  return (
    <div className="page-content dashboard-page">
      <div className="welcome-banner">
        <div>
          <span className="welcome-banner__eyebrow">LAB OVERVIEW</span>
          <h2>Good day. Here’s your lab at a glance.</h2>
          <p>Keep equipment running and get the right repairs moving first.</p>
        </div>
        <button className="button button--white" onClick={() => onNavigate('faults')}>
          <Icon name="plus" size={17} /> Report a fault
        </button>
        <div aria-hidden="true" className="welcome-banner__orbit welcome-banner__orbit--one" />
        <div aria-hidden="true" className="welcome-banner__orbit welcome-banner__orbit--two" />
      </div>

      <section aria-label="Laboratory summary" className="metric-grid">
        <MetricCard icon="flask" label="Total equipment" value={formatNumber(data.equipment.total)} note="Registered assets" tone="blue" />
        <MetricCard icon="check" label="Operational" value={formatNumber(data.equipment.operational)} note="Ready for use" tone="green" />
        <MetricCard icon="wrench" label="Under repair" value={formatNumber(data.equipment.underRepair)} note="Needs attention" tone="amber" />
        <MetricCard icon="clock" label="Active faults" value={formatNumber(data.activeFaults)} note="Open repair reports" tone="red" />
        <MetricCard icon="chart" label="Resolved faults" value={formatNumber(data.resolvedFaults)} note="In selected period" tone="teal" />
        <MetricCard icon="clock" label="Total downtime" value={formatHours(data.totalDowntimeHours)} note="Unique equipment downtime" tone="blue" />
        <MetricCard icon="chart" label="Average repair" value={formatHours(data.averageRepairHours)} note="Resolved reports" tone="green" />
      </section>

      <section className="dashboard-grid">
        <article className="panel priority-panel">
          <header className="panel__header">
            <div><span className="section-kicker">ACTION REQUIRED</span><h3>Priority repair queue</h3></div>
            <button className="text-button" onClick={() => onNavigate('faults')}>View all <Icon name="arrow" size={15} /></button>
          </header>
          {faults.filter((fault) => fault.active).length === 0
            ? <EmptyState title="All clear" message="There are no active repair reports right now." />
            : <div className="queue-list">
              {faults.filter((fault) => fault.active).slice(0, 4).map((fault) => (
                <article className="queue-item" key={fault._id}>
                  <span className="queue-item__rank">#{String(faults.indexOf(fault) + 1).padStart(2, '0')}</span>
                  <div className="queue-item__main">
                    <div className="queue-item__title"><strong>{fault.title}</strong><StatusBadge value={fault.priorityBand} /></div>
                    <span className="muted">{fault.equipment?.name || 'Equipment'} · {fault.equipment?.assetTag || '—'}</span>
                    <PriorityBreakdown explanation={fault.priorityExplanation} />
                  </div>
                  <div className="queue-item__score"><strong>{fault.priorityScore}</strong><span> / 100</span></div>
                </article>
              ))}
            </div>}
        </article>

        <article className="panel">
          <header className="panel__header"><div><span className="section-kicker">ASSET HEALTH</span><h3>Equipment status</h3></div></header>
          <div className="chart-summary"><strong>{formatNumber(data.equipment.total)}</strong><span>assets in your lab</span></div>
          <div className="status-stack">
            {equipmentStatuses.map(([key, label]) => (
              <BarRow color={key === 'underRepair' ? 'amber' : key === 'retired' ? 'slate' : 'teal'} key={key} label={label} max={maxEquipment} value={data.equipment[key] || 0} />
            ))}
          </div>
          <div className="chart-footnote"><span className="live-dot" /> Live equipment records</div>
        </article>
      </section>

      <section className="dashboard-grid dashboard-grid--lower">
        <article className="panel">
          <header className="panel__header"><div><span className="section-kicker">REPAIR LOAD</span><h3>Priority distribution</h3></div><span className="mini-label">Selected 30-day period</span></header>
          <div className="status-stack">
            {['high', 'medium', 'low'].map((priority) => (
              <BarRow color={priority} key={priority} label={`${priority[0].toUpperCase()}${priority.slice(1)} priority`} max={maxPriority} value={priorityCounts[priority] || 0} />
            ))}
          </div>
          <div className="chart-footnote">Automatically ranked by impact, severity, criticality and time down.</div>
        </article>

        <article className="panel">
          <header className="panel__header"><div><span className="section-kicker">DOWNTIME WATCH</span><h3>Longest active outages</h3></div><button className="text-button" onClick={() => onNavigate('analytics')}>Analytics <Icon name="arrow" size={15} /></button></header>
          {longDowntimes.length === 0
            ? <EmptyState title="No active downtime" message="Equipment downtime will appear when a fault is reported." />
            : <div className="outage-list">{longDowntimes.map((fault) => (
              <div className="outage-row" key={fault._id}>
                <span className="outage-row__icon"><Icon name="clock" size={17} /></span>
                <div className="outage-row__body"><strong>{fault.equipment?.name || fault.title}</strong><small>{fault.title}</small></div>
                <strong className="outage-row__hours">{formatHours(fault.downtimeHours)}</strong>
              </div>
            ))}</div>}
        </article>
      </section>
      <p className="data-note">Dashboard metrics are loaded from the LabRescue API. Downtime total merges overlapping reports for each asset.</p>
      <RecordScopeNote recordOrigins={data.recordOrigins} />
    </div>
  );
}
