import mongoose from 'mongoose';

const statusHistorySchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ['reported', 'acknowledged', 'in_progress', 'resolved', 'closed'],
    required: true
  },
  changedAt: { type: Date, required: true, default: Date.now },
  note: { type: String, trim: true, maxlength: 500, default: '' }
}, { _id: false });

const faultReportSchema = new mongoose.Schema({
  equipment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Equipment',
    required: true
  },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 3000 },
  severity: { type: Number, required: true, min: 1, max: 5 },
  impact: { type: Number, required: true, min: 1, max: 5 },
  reporterName: { type: String, required: true, trim: true, maxlength: 120 },
  reporterContact: { type: String, required: true, trim: true, maxlength: 160 },
  downSince: { type: Date, required: true },
  reportedAt: { type: Date, required: true, default: Date.now },
  status: {
    type: String,
    enum: ['reported', 'acknowledged', 'in_progress', 'resolved', 'closed'],
    required: true,
    default: 'reported'
  },
  active: { type: Boolean, required: true, default: true },
  resolvedAt: { type: Date, default: null },
  seedKey: { type: String, trim: true, unique: true, sparse: true },
  recordOrigin: { type: String, enum: ['operational', 'demo', 'verification'] },
  statusHistory: { type: [statusHistorySchema], default: [] }
}, { timestamps: true });

faultReportSchema.index(
  { equipment: 1 },
  { unique: true, partialFilterExpression: { active: true } }
);

faultReportSchema.pre('validate', function validateFaultTimes() {
  if (this.downSince && this.reportedAt && this.downSince > this.reportedAt) {
    this.invalidate('downSince', 'Downtime cannot start after the fault was reported.');
  }

  if (this.resolvedAt && this.downSince && this.resolvedAt < this.downSince) {
    this.invalidate('resolvedAt', 'Resolution time cannot be before downtime started.');
  }

  if (this.active && ['resolved', 'closed'].includes(this.status)) {
    this.invalidate('active', 'Resolved or closed faults cannot remain active.');
  }
});

export default mongoose.model('FaultReport', faultReportSchema);
