import { useCallback, useEffect, useState } from 'react';
import Icon from '../../components/Icon.jsx';
import Modal from '../../components/Modal.jsx';
import { EmptyState, ErrorState, LoadingState } from '../../components/PageState.jsx';
import PriorityBreakdown from '../../components/PriorityBreakdown.jsx';
import StatusBadge from '../../components/StatusBadge.jsx';
import { apiRequest, queryString } from '../../services/api.js';
import { formatDate, formatHours, getErrorMessage, localDateTimeValue } from '../../services/format.js';

const nextStatus = {
  reported: ['acknowledged', 'Acknowledge'],
  acknowledged: ['in_progress', 'Start repair'],
  in_progress: ['resolved', 'Resolve fault'],
  resolved: ['closed', 'Close report']
};

function FaultForm({ onCancel, onSaved }) {
  const [equipment, setEquipment] = useState([]);
  const [loadingEquipment, setLoadingEquipment] = useState(true);
  const [values, setValues] = useState({
    equipment: '',
    title: '',
    description: '',
    severity: 3,
    impact: 3,
    reporterName: '',
    reporterContact: '',
    downSince: localDateTimeValue()
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/equipment?limit=100')
      .then((result) => {
        if (active) setEquipment(result.items.filter((item) => item.status !== 'retired'));
      })
      .catch((requestError) => { if (active) setError(getErrorMessage(requestError)); })
      .finally(() => { if (active) setLoadingEquipment(false); });
    return () => { active = false; };
  }, []);

  function update(event) {
    const { name, value } = event.target;
    setValues((current) => ({ ...current, [name]: ['severity', 'impact'].includes(name) ? Number(value) : value }));
  }

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await apiRequest('/faults', {
        method: 'POST',
        body: JSON.stringify({
          ...values,
          downSince: values.downSince ? new Date(values.downSince).toISOString() : undefined
        })
      });
      onSaved();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="modal-form" onSubmit={submit}>
      <div className="form-grid modal-form__body">
        {error && <div className="form-error" role="alert">{error}</div>}
        <label className="form-grid__full">Equipment
          <select disabled={loadingEquipment} name="equipment" onChange={update} required value={values.equipment}>
            <option value="">{loadingEquipment ? 'Loading equipment…' : 'Select equipment'}</option>
            {equipment.map((item) => <option key={item._id} value={item._id}>{item.assetTag} · {item.name} ({item.status.replace('_', ' ')})</option>)}
          </select>
        </label>
        {!loadingEquipment && equipment.length === 0 && <p className="form-hint form-grid__full">Register equipment before reporting a fault.</p>}
        <label className="form-grid__full">Fault title<input autoFocus maxLength="160" name="title" onChange={update} required value={values.title} /></label>
        <label className="form-grid__full">What happened?<textarea maxLength="3000" name="description" onChange={update} required rows="3" value={values.description} /></label>
        <label>Severity
          <select name="severity" onChange={update} value={values.severity}>
            {[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level} · {['Minor', 'Low', 'Moderate', 'High', 'Critical'][level - 1]}</option>)}
          </select>
        </label>
        <label>Laboratory impact
          <select name="impact" onChange={update} value={values.impact}>
            {[1, 2, 3, 4, 5].map((level) => <option key={level} value={level}>{level} · {['One user', 'Small group', 'Several users', 'Most of lab', 'Lab-wide'][level - 1]}</option>)}
          </select>
        </label>
        <label>Reporter name<input autoComplete="name" maxLength="120" name="reporterName" onChange={update} required value={values.reporterName} /></label>
        <label>Reporter contact<input autoComplete="email" maxLength="160" name="reporterContact" onChange={update} required value={values.reporterContact} /></label>
        <label className="form-grid__full">Downtime began<input max={localDateTimeValue()} name="downSince" onChange={update} required type="datetime-local" value={values.downSince} /></label>
        <p className="form-hint form-grid__full">Use fictional reporter details in this demo and do not enter sensitive personal information.</p>
      </div>
      <div className="form-actions modal-form__footer">
        <button className="button button--secondary" onClick={onCancel} type="button">Cancel</button>
        <button className="button button--primary" disabled={saving || loadingEquipment || equipment.length === 0} type="submit">{saving ? 'Submitting…' : 'Submit fault report'}</button>
      </div>
    </form>
  );
}

function FaultCard({ fault, onStatusChange, updating }) {
  const action = nextStatus[fault.status];
  return (
    <article className={`fault-card${fault.active ? '' : ' fault-card--resolved'}`}>
      <div className="fault-card__top">
        <div className="fault-card__identity">
          <div className={`priority-score priority-score--${fault.priorityBand}`}><strong>{fault.priorityScore}</strong><small>/100</small></div>
          <div><h3>{fault.title}</h3><span>{fault.equipment?.name || 'Equipment'} · {fault.equipment?.assetTag || '—'}</span></div>
        </div>
        <div className="fault-card__badges"><StatusBadge value={fault.priorityBand} /><StatusBadge value={fault.status} /></div>
      </div>
      <p className="fault-card__description">{fault.description}</p>
      <div className="fault-card__meta">
        <span><strong>Severity</strong> {fault.severity}/5</span>
        <span><strong>Impact</strong> {fault.impact}/5</span>
        <span><strong>Down</strong> {formatHours(fault.downtimeHours)}</span>
        <span><strong>Reported</strong> {formatDate(fault.reportedAt)}</span>
      </div>
      <div className="fault-card__explanation">
        <strong>Why this priority?</strong>
        <p>{fault.priorityExplanation?.summary}</p>
        <PriorityBreakdown explanation={fault.priorityExplanation} />
      </div>
      <details className="fault-history">
        <summary>Status history <span>{fault.statusHistory?.length || 0} updates</span></summary>
        <div className="timeline timeline--compact">
          {fault.statusHistory?.map((entry, index) => (
            <div className="timeline-item" key={`${entry.status}-${index}`}>
              <span className="timeline-item__dot" />
              <div className="timeline-item__content timeline-item__content--inline">
                <StatusBadge value={entry.status} /><span>{formatDate(entry.changedAt)}</span>
                {entry.note && <small>{entry.note}</small>}
              </div>
            </div>
          ))}
        </div>
      </details>
      {action && <div className="fault-card__actions">
        <button className="button button--primary button--small" disabled={updating} onClick={() => onStatusChange(fault, action[0])}>
          {updating ? 'Updating…' : action[1]} <Icon name="arrow" size={15} />
        </button>
      </div>}
    </article>
  );
}

export default function FaultsPage() {
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', status: '', priority: '' });
  const [searchText, setSearchText] = useState('');
  const [updating, setUpdating] = useState('');
  const [reportOpen, setReportOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const result = await apiRequest(`/faults${queryString({ ...filters, page, limit: 10 })}`);
      setItems(result.items);
      setPagination(result.pagination);
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [filters, page]);

  useEffect(() => { load(); }, [load]);

  function search(event) {
    event.preventDefault();
    setPage(1);
    setFilters((current) => ({ ...current, q: searchText.trim() }));
  }

  async function changeStatus(fault, status) {
    setUpdating(fault._id);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/faults/${fault._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note: `Status changed to ${status.replace('_', ' ')} from the repair queue.` })
      });
      setNotice(`Repair status updated to ${status.replace('_', ' ')}.`);
      await load();
    } catch (requestError) {
      setError(getErrorMessage(requestError));
    } finally {
      setUpdating('');
    }
  }

  async function saved() {
    setReportOpen(false);
    setPage(1);
    setFilters({ q: '', status: '', priority: '' });
    setSearchText('');
    setNotice('Fault report submitted and equipment marked under repair.');
    try {
      const result = await apiRequest('/faults?page=1&limit=10');
      setItems(result.items);
      setPagination(result.pagination);
      setError('');
    } catch (requestError) {
      setError('');
      setNotice('Fault submitted successfully, but the repair queue could not refresh. Use retry or reload the page.');
    }
  }

  return (
    <div className="page-content">
      <div className="page-heading">
        <div><span className="section-kicker">REPAIR OPERATIONS</span><h2>Priority repair queue</h2><p>Work through the most important equipment issues first.</p></div>
        <button className="button button--primary" onClick={() => setReportOpen(true)}><Icon name="plus" size={17} /> Report a fault</button>
      </div>
      {notice && <div className="notice notice--success" role="status"><Icon name="check" size={17} />{notice}<button aria-label="Dismiss message" className="notice__close" onClick={() => setNotice('')}><Icon name="close" size={16} /></button></div>}
      {error && <ErrorState message={error} onRetry={load} />}

      <section className="panel queue-controls">
        <form className="search-form" onSubmit={search}><Icon name="search" size={18} /><input aria-label="Search faults" onChange={(event) => setSearchText(event.target.value)} placeholder="Search reports, equipment or reporter…" value={searchText} /><button className="button button--secondary button--small" type="submit">Search</button></form>
        <label><span className="sr-only">Filter by priority</span><select onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, priority: event.target.value })); }} value={filters.priority}><option value="">All priorities</option><option value="high">High priority</option><option value="medium">Medium priority</option><option value="low">Low priority</option></select></label>
        <label><span className="sr-only">Filter by repair status</span><select onChange={(event) => { setPage(1); setFilters((current) => ({ ...current, status: event.target.value })); }} value={filters.status}><option value="">All statuses</option><option value="reported">Reported</option><option value="acknowledged">Acknowledged</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option><option value="closed">Closed</option></select></label>
      </section>

      {loading ? <LoadingState label="Loading repair queue" />
        : !error && items.length === 0 ? <EmptyState title="No fault reports found" message={filters.q || filters.status || filters.priority ? 'Try adjusting the filters.' : 'No equipment faults have been reported.'} />
          : <div className="fault-list">{items.map((fault) => <FaultCard fault={fault} key={fault._id} onStatusChange={changeStatus} updating={updating === fault._id} />)}</div>}
      {!loading && pagination && pagination.total > 0 && <div className="pagination">
        <span>{pagination.total} reports · page {pagination.page} of {pagination.totalPages}</span>
        <div><button className="button button--secondary button--small" disabled={!pagination.hasPreviousPage} onClick={() => setPage((value) => value - 1)}>Previous</button><button className="button button--secondary button--small" disabled={!pagination.hasNextPage} onClick={() => setPage((value) => value + 1)}>Next</button></div>
      </div>}
      {reportOpen && <Modal onClose={() => setReportOpen(false)} title="Report an equipment fault" wide><FaultForm onCancel={() => setReportOpen(false)} onSaved={saved} /></Modal>}
    </div>
  );
}
