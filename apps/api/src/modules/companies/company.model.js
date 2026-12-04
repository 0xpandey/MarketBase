import mongoose from 'mongoose';

export const COMPANY_SIZES = Object.freeze({
  SMALL: 'small',
  MEDIUM: 'medium',
  LARGE: 'large',
  ENTERPRISE: 'enterprise',
});

export const VALID_COMPANY_SIZES = Object.freeze(Object.values(COMPANY_SIZES));

export const COMPANY_STATUSES = Object.freeze({
  PROSPECT: 'prospect',
  CUSTOMER: 'customer',
  INACTIVE: 'inactive',
});

export const VALID_COMPANY_STATUSES = Object.freeze(Object.values(COMPANY_STATUSES));

export const INTENT_LEVELS = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
});

export const VALID_INTENT_LEVELS = Object.freeze(Object.values(INTENT_LEVELS));

const DOMAIN_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function isValidHttpUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return false;
  }
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidDomain(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized.length <= 253 && DOMAIN_REGEX.test(normalized);
}

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const companySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Company name is required.'],
      trim: true,
      minlength: [1, 'Company name is required.'],
      maxlength: [150, 'Company name must be at most 150 characters.'],
    },
    industry: {
      type: String,
      required: [true, 'Industry is required.'],
      trim: true,
      minlength: [1, 'Industry is required.'],
      maxlength: [100, 'Industry must be at most 100 characters.'],
    },
    country: {
      type: String,
      required: [true, 'Country is required.'],
      trim: true,
      minlength: [1, 'Country is required.'],
      maxlength: [100, 'Country must be at most 100 characters.'],
    },
    companySize: {
      type: String,
      enum: {
        values: VALID_COMPANY_SIZES,
        message: 'Company size must be one of: small, medium, large, enterprise.',
      },
      required: [true, 'Company size is required.'],
    },
    status: {
      type: String,
      enum: {
        values: VALID_COMPANY_STATUSES,
        message: 'Status must be one of: prospect, customer, inactive.',
      },
      default: COMPANY_STATUSES.PROSPECT,
      required: [true, 'Company status is required.'],
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Company owner is required.'],
    },
    website: {
      type: String,
      trim: true,
      maxlength: [300, 'Website URL must be at most 300 characters.'],
      default: undefined,
      validate: {
        validator: (value) => value === undefined || isValidHttpUrl(value),
        message: 'Website must be a valid http:// or https:// URL.',
      },
    },
    domain: {
      type: String,
      lowercase: true,
      trim: true,
      maxlength: [253, 'Domain must be at most 253 characters.'],
      default: undefined,
      validate: {
        validator: (value) => value === undefined || isValidDomain(value),
        message: 'Domain must be a valid hostname (e.g., example.com).',
      },
    },
    location: {
      type: String,
      trim: true,
      maxlength: [150, 'Location must be at most 150 characters.'],
      default: undefined,
    },
    city: {
      type: String,
      trim: true,
      maxlength: [100, 'City must be at most 100 characters.'],
      default: undefined,
    },
    employeeCount: {
      type: Number,
      min: [1, 'Employee count must be at least 1.'],
      default: undefined,
      validate: {
        validator: (value) => value === undefined || (Number.isFinite(value) && Number.isInteger(value)),
        message: 'Employee count must be a positive integer.',
      },
    },
    annualRevenue: {
      type: Number,
      min: [0, 'Annual revenue cannot be negative.'],
      default: undefined,
      validate: {
        validator: (value) => value === undefined || Number.isFinite(value),
        message: 'Annual revenue must be a finite non-negative number.',
      },
    },
    lastActivityAt: {
      type: Date,
      default: null,
    },
    intentScore: {
      type: Number,
      min: [0, 'Intent score cannot be negative.'],
      max: [100, 'Intent score cannot exceed 100.'],
      default: 0,
    },
    intentLevel: {
      type: String,
      enum: {
        values: VALID_INTENT_LEVELS,
        message: 'Intent level must be one of: low, medium, high.',
      },
      default: INTENT_LEVELS.LOW,
    },
    isDemoAccount: {
      type: Boolean,
      default: false,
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

companySchema.index({ domain: 1 }, { unique: true, sparse: true });
companySchema.index({ industry: 1, country: 1, intentScore: -1 });
companySchema.index({ owner: 1, isArchived: 1 });
companySchema.index({ status: 1, isArchived: 1 });
companySchema.index({ isDemoAccount: 1, isArchived: 1 });
companySchema.index({ intentScore: -1 });
companySchema.index({ name: 'text', domain: 'text' });

export const Company = mongoose.models.Company || mongoose.model('Company', companySchema);
