import mongoose from 'mongoose';
import { VALID_COMPANY_SIZES } from '../companies/company.model.js';

export const CAMPAIGN_CHANNELS = Object.freeze({
  EMAIL: 'email',
  LINKEDIN: 'linkedin',
  WEBINAR: 'webinar',
  OUTBOUND: 'outbound',
  MULTI_CHANNEL: 'multi_channel',
});

export const VALID_CAMPAIGN_CHANNELS = Object.freeze(Object.values(CAMPAIGN_CHANNELS));

export const CAMPAIGN_STATUSES = Object.freeze({
  DRAFT: 'draft',
  ACTIVE: 'active',
  PAUSED: 'paused',
  COMPLETED: 'completed',
  ARCHIVED: 'archived',
});

export const VALID_CAMPAIGN_STATUSES = Object.freeze(Object.values(CAMPAIGN_STATUSES));

export const ALLOWED_CAMPAIGN_TRANSITIONS = Object.freeze({
  [CAMPAIGN_STATUSES.DRAFT]: Object.freeze([
    CAMPAIGN_STATUSES.ACTIVE,
    CAMPAIGN_STATUSES.ARCHIVED,
  ]),
  [CAMPAIGN_STATUSES.ACTIVE]: Object.freeze([
    CAMPAIGN_STATUSES.PAUSED,
    CAMPAIGN_STATUSES.COMPLETED,
    CAMPAIGN_STATUSES.ARCHIVED,
  ]),
  [CAMPAIGN_STATUSES.PAUSED]: Object.freeze([
    CAMPAIGN_STATUSES.ACTIVE,
    CAMPAIGN_STATUSES.COMPLETED,
    CAMPAIGN_STATUSES.ARCHIVED,
  ]),
  [CAMPAIGN_STATUSES.COMPLETED]: Object.freeze([CAMPAIGN_STATUSES.ARCHIVED]),
  [CAMPAIGN_STATUSES.ARCHIVED]: Object.freeze([]),
});

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const audienceCriteriaSchema = new mongoose.Schema(
  {
    industry: {
      type: String,
      trim: true,
      maxlength: [100, 'Audience industry must be at most 100 characters.'],
      default: undefined,
    },
    country: {
      type: String,
      trim: true,
      maxlength: [100, 'Audience country must be at most 100 characters.'],
      default: undefined,
    },
    minIntentScore: {
      type: Number,
      min: [0, 'Minimum intent score must be at least 0.'],
      max: [100, 'Minimum intent score must be at most 100.'],
      default: undefined,
      validate: {
        validator: (value) => value === undefined || Number.isFinite(value),
        message: 'Minimum intent score must be a finite number.',
      },
    },
    companySizes: {
      type: [
        {
          type: String,
          enum: {
            values: VALID_COMPANY_SIZES,
            message: 'Company size must be one of: small, medium, large, enterprise.',
          },
        },
      ],
      default: undefined,
    },
  },
  {
    _id: false,
    strict: 'throw',
  }
);

const campaignSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Campaign name is required.'],
      trim: true,
      minlength: [1, 'Campaign name is required.'],
      maxlength: [150, 'Campaign name must be at most 150 characters.'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Campaign description must be at most 1000 characters.'],
      default: '',
    },
    channel: {
      type: String,
      enum: {
        values: VALID_CAMPAIGN_CHANNELS,
        message: 'Channel must be one of: email, linkedin, webinar, outbound, multi_channel.',
      },
      required: [true, 'Campaign channel is required.'],
    },
    status: {
      type: String,
      enum: {
        values: VALID_CAMPAIGN_STATUSES,
        message: 'Status must be one of: draft, active, paused, completed, archived.',
      },
      default: CAMPAIGN_STATUSES.DRAFT,
      required: [true, 'Campaign status is required.'],
    },
    audienceCriteria: {
      type: audienceCriteriaSchema,
      default: () => ({}),
    },
    targetLeadCount: {
      type: Number,
      min: [1, 'Target lead count must be at least 1.'],
      default: null,
      validate: {
        validator: (value) => value === null || value === undefined || Number.isInteger(value),
        message: 'Target lead count must be an integer.',
      },
    },
    startDate: {
      type: Date,
      default: null,
    },
    endDate: {
      type: Date,
      default: null,
      validate: {
        validator: function validateEndDate(value) {
          if (!value || !this.startDate) return true;
          return value >= this.startDate;
        },
        message: 'End date must be on or after start date.',
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Campaign creator is required.'],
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

campaignSchema.pre('validate', function validateCampaignInvariants() {
  if (this.startDate && this.endDate && this.endDate < this.startDate) {
    this.invalidate('endDate', 'End date must be on or after start date.');
  }

  if (this.status === CAMPAIGN_STATUSES.ARCHIVED && !this.archivedAt) {
    this.archivedAt = new Date();
  } else if (this.status !== CAMPAIGN_STATUSES.ARCHIVED && this.archivedAt !== null && this.archivedAt !== undefined) {
    this.invalidate('archivedAt', 'Archived timestamp can only be set when campaign status is archived.');
  }
});

campaignSchema.index({ status: 1, startDate: -1 });
campaignSchema.index({ channel: 1, status: 1 });
campaignSchema.index({ createdBy: 1 });
campaignSchema.index({ updatedAt: -1 });

export const Campaign = mongoose.model('Campaign', campaignSchema);
