import mongoose from 'mongoose';

export const LEAD_STATUSES = Object.freeze({
  NEW: 'new',
  CONTACTED: 'contacted',
  QUALIFIED: 'qualified',
  PROPOSAL: 'proposal',
  NEGOTIATION: 'negotiation',
  CONVERTED: 'converted',
  LOST: 'lost',
});

export const VALID_LEAD_STATUSES = Object.freeze(Object.values(LEAD_STATUSES));

export const TERMINAL_LEAD_STATUSES = Object.freeze([
  LEAD_STATUSES.CONVERTED,
  LEAD_STATUSES.LOST,
]);

export const ALLOWED_LEAD_TRANSITIONS = Object.freeze({
  [LEAD_STATUSES.NEW]: Object.freeze([
    LEAD_STATUSES.CONTACTED,
    LEAD_STATUSES.QUALIFIED,
    LEAD_STATUSES.LOST,
  ]),
  [LEAD_STATUSES.CONTACTED]: Object.freeze([
    LEAD_STATUSES.QUALIFIED,
    LEAD_STATUSES.PROPOSAL,
    LEAD_STATUSES.LOST,
  ]),
  [LEAD_STATUSES.QUALIFIED]: Object.freeze([
    LEAD_STATUSES.PROPOSAL,
    LEAD_STATUSES.NEGOTIATION,
    LEAD_STATUSES.LOST,
  ]),
  [LEAD_STATUSES.PROPOSAL]: Object.freeze([
    LEAD_STATUSES.NEGOTIATION,
    LEAD_STATUSES.CONVERTED,
    LEAD_STATUSES.LOST,
  ]),
  [LEAD_STATUSES.NEGOTIATION]: Object.freeze([
    LEAD_STATUSES.CONVERTED,
    LEAD_STATUSES.LOST,
  ]),
  [LEAD_STATUSES.CONVERTED]: Object.freeze([]),
  [LEAD_STATUSES.LOST]: Object.freeze([]),
});

export const LEAD_SOURCES = Object.freeze({
  ERP_ENQUIRY: 'erp_enquiry',
  CAMPAIGN: 'campaign',
  MANUAL: 'manual',
  OUTBOUND: 'outbound',
});

export const VALID_LEAD_SOURCES = Object.freeze(Object.values(LEAD_SOURCES));

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const leadSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Lead title is required.'],
      trim: true,
      minlength: [1, 'Lead title is required.'],
      maxlength: [160, 'Lead title must be at most 160 characters.'],
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    isVerifiedCompany: {
      type: Boolean,
      default: true,
    },
    enquiryCompanyName: {
      type: String,
      trim: true,
      maxlength: [150, 'Enquiry company name must be at most 150 characters.'],
      default: null,
    },
    enquiryIdempotencyKey: {
      type: String,
      trim: true,
      default: undefined,
    },
    contact: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned user is required.'],
    },
    source: {
      type: String,
      enum: {
        values: VALID_LEAD_SOURCES,
        message: 'Source must be one of: erp_enquiry, campaign, manual, outbound.',
      },
      required: [true, 'Lead source is required.'],
    },
    campaign: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campaign',
      default: null,
    },
    campaignAttributedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    campaignAttributedAt: {
      type: Date,
      default: null,
    },
    status: {
      type: String,
      enum: {
        values: VALID_LEAD_STATUSES,
        message:
          'Status must be one of: new, contacted, qualified, proposal, negotiation, converted, lost.',
      },
      default: LEAD_STATUSES.NEW,
      required: [true, 'Lead status is required.'],
    },
    estimatedValue: {
      type: Number,
      min: [0, 'Estimated value cannot be negative.'],
      default: 0,
      validate: {
        validator: (value) => Number.isFinite(value),
        message: 'Estimated value must be a finite number.',
      },
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [2000, 'Notes must be at most 2000 characters.'],
      default: '',
    },
    convertedAt: {
      type: Date,
      default: null,
    },
    lostReason: {
      type: String,
      trim: true,
      maxlength: [300, 'Lost reason must be at most 300 characters.'],
      default: null,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    archivedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    strict: 'throw',
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  }
);

leadSchema.pre('validate', function validateLeadInvariants() {
  if (this.isVerifiedCompany && !this.company) {
    this.invalidate('company', 'Company is required for verified leads.');
  }

  if (!this.isVerifiedCompany && (!this.enquiryCompanyName || !this.enquiryCompanyName.trim())) {
    this.invalidate(
      'enquiryCompanyName',
      'Enquiry company name is required for unverified enquiries.'
    );
  }

  if (this.status === LEAD_STATUSES.LOST) {
    if (typeof this.lostReason !== 'string' || !this.lostReason.trim()) {
      this.invalidate('lostReason', 'Lost reason is required when marking a lead as lost.');
    }
  } else if (this.lostReason !== null && this.lostReason !== undefined && this.lostReason !== '') {
    this.invalidate('lostReason', 'Lost reason can only be set when lead status is lost.');
  }

  if (this.status === LEAD_STATUSES.CONVERTED && !this.convertedAt) {
    this.invalidate('convertedAt', 'Converted timestamp is required when lead status is converted.');
  } else if (this.status !== LEAD_STATUSES.CONVERTED && this.convertedAt !== null && this.convertedAt !== undefined) {
    this.invalidate('convertedAt', 'Converted timestamp can only be set when lead status is converted.');
  }
});

leadSchema.index({ company: 1, status: 1 });
leadSchema.index({ assignedTo: 1, status: 1 });
leadSchema.index({ campaign: 1, status: 1 });
leadSchema.index({ enquiryIdempotencyKey: 1 }, { unique: true, sparse: true });
leadSchema.index({ createdAt: -1 });
leadSchema.index({ isArchived: 1, createdAt: -1 });
leadSchema.index({ isArchived: 1, convertedAt: -1 });
leadSchema.index({ isArchived: 1, updatedAt: -1 });

export const Lead = mongoose.models.Lead || mongoose.model('Lead', leadSchema);
