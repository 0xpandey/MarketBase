import mongoose from 'mongoose';
import { isValidEmail } from '../contacts/contact.model.js';
import { ACTIVITY_EVENT_TYPES, VALID_ACTIVITY_EVENT_TYPES } from '../intent/intent.rules.js';

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

const VISIT_EVENTS = new Set([
  ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT,
  ACTIVITY_EVENT_TYPES.PRODUCT_VISIT,
  ACTIVITY_EVENT_TYPES.PRICING_VISIT,
]);

const EVENT_ALLOWED_METADATA_KEYS = Object.freeze({
  [ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT]: new Set(['pageTitle', 'referrer']),
  [ACTIVITY_EVENT_TYPES.PRODUCT_VISIT]: new Set(['pageTitle', 'referrer']),
  [ACTIVITY_EVENT_TYPES.PRICING_VISIT]: new Set(['pageTitle', 'referrer']),
  [ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD]: new Set(['brochureName', 'brochureVersion']),
  [ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION]: new Set([
    'contactName',
    'contactEmail',
    'companyName',
    'enquirySubject',
    'enquiryMessage',
  ]),
  [ACTIVITY_EVENT_TYPES.REPEATED_VISIT]: new Set(['previousSessionId']),
});

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const activityMetadataSchema = new mongoose.Schema(
  {
    pageTitle: {
      type: String,
      trim: true,
      maxlength: [120, 'pageTitle must be at most 120 characters.'],
      default: undefined,
    },
    referrer: {
      type: String,
      trim: true,
      maxlength: [250, 'referrer must be at most 250 characters.'],
      default: undefined,
    },
    brochureName: {
      type: String,
      trim: true,
      maxlength: [120, 'brochureName must be at most 120 characters.'],
      default: undefined,
    },
    brochureVersion: {
      type: String,
      trim: true,
      maxlength: [30, 'brochureVersion must be at most 30 characters.'],
      default: undefined,
    },
    contactName: {
      type: String,
      trim: true,
      maxlength: [100, 'contactName must be at most 100 characters.'],
      default: undefined,
    },
    contactEmail: {
      type: String,
      lowercase: true,
      trim: true,
      maxlength: [254, 'contactEmail must be at most 254 characters.'],
      default: undefined,
      validate: {
        validator: (value) => value === undefined || isValidEmail(value),
        message: 'contactEmail must be a valid email address.',
      },
    },
    companyName: {
      type: String,
      trim: true,
      maxlength: [150, 'companyName must be at most 150 characters.'],
      default: undefined,
    },
    enquirySubject: {
      type: String,
      trim: true,
      maxlength: [150, 'enquirySubject must be at most 150 characters.'],
      default: undefined,
    },
    enquiryMessage: {
      type: String,
      trim: true,
      maxlength: [1000, 'enquiryMessage must be at most 1000 characters.'],
      default: undefined,
    },
    previousSessionId: {
      type: String,
      trim: true,
      default: undefined,
      validate: {
        validator: (value) => value === undefined || isValidUuid(value),
        message: 'previousSessionId must be a valid UUID.',
      },
    },
  },
  {
    _id: false,
    strict: 'throw',
  }
);

const activitySchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company is required for Activity.'],
    },
    contact: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Contact',
      default: null,
    },
    visitorId: {
      type: String,
      required: [true, 'visitorId is required.'],
      trim: true,
      validate: {
        validator: isValidUuid,
        message: 'visitorId must be a valid UUID.',
      },
    },
    sessionId: {
      type: String,
      required: [true, 'sessionId is required.'],
      trim: true,
      validate: {
        validator: isValidUuid,
        message: 'sessionId must be a valid UUID.',
      },
    },
    eventType: {
      type: String,
      enum: {
        values: VALID_ACTIVITY_EVENT_TYPES,
        message: 'Invalid activity eventType.',
      },
      required: [true, 'eventType is required.'],
    },
    pageUrl: {
      type: String,
      trim: true,
      maxlength: [500, 'pageUrl must be at most 500 characters.'],
      default: undefined,
    },
    pointsAwarded: {
      type: Number,
      required: [true, 'pointsAwarded is required.'],
      min: [0, 'pointsAwarded cannot be negative.'],
      max: [30, 'pointsAwarded cannot exceed 30.'],
      validate: {
        validator: (value) => Number.isFinite(value) && Number.isInteger(value),
        message: 'pointsAwarded must be an integer.',
      },
    },
    idempotencyKey: {
      type: String,
      required: [true, 'idempotencyKey is required.'],
      trim: true,
      minlength: [1, 'idempotencyKey is required.'],
      maxlength: [256, 'idempotencyKey must be at most 256 characters.'],
    },
    metadata: {
      type: activityMetadataSchema,
      default: () => ({}),
    },
    occurredAt: {
      type: Date,
      required: [true, 'occurredAt is required.'],
      default: Date.now,
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
    strict: 'throw',
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  }
);

activitySchema.pre('validate', function validateActivityMetadata() {
  const allowedKeys = EVENT_ALLOWED_METADATA_KEYS[this.eventType];
  if (!allowedKeys) {
    return;
  }

  const metaObj =
    this.metadata && typeof this.metadata.toObject === 'function'
      ? this.metadata.toObject()
      : this.metadata || {};

  for (const [key, value] of Object.entries(metaObj)) {
    if (value !== undefined && !allowedKeys.has(key)) {
      this.invalidate(
        `metadata.${key}`,
        `Metadata field "${key}" is not allowed for eventType "${this.eventType}".`
      );
    }
  }

  if (this.eventType === ACTIVITY_EVENT_TYPES.BROCHURE_DOWNLOAD) {
    if (typeof metaObj.brochureName !== 'string' || !metaObj.brochureName.trim()) {
      this.invalidate('metadata.brochureName', 'brochureName is required for brochure_download.');
    }
  }

  if (this.eventType === ACTIVITY_EVENT_TYPES.CONTACT_SUBMISSION) {
    if (typeof metaObj.contactName !== 'string' || !metaObj.contactName.trim()) {
      this.invalidate('metadata.contactName', 'contactName is required for contact_submission.');
    }
    if (typeof metaObj.contactEmail !== 'string' || !isValidEmail(metaObj.contactEmail)) {
      this.invalidate(
        'metadata.contactEmail',
        'Valid contactEmail is required for contact_submission.'
      );
    }
  }

  if (this.eventType === ACTIVITY_EVENT_TYPES.REPEATED_VISIT) {
    if (typeof metaObj.previousSessionId !== 'string' || !isValidUuid(metaObj.previousSessionId)) {
      this.invalidate(
        'metadata.previousSessionId',
        'previousSessionId UUID is required for repeated_visit.'
      );
    }
  }

  if (VISIT_EVENTS.has(this.eventType)) {
    // Optional pageTitle and referrer only; validated above.
  }
});

activitySchema.index({ company: 1, occurredAt: -1 });
activitySchema.index({ occurredAt: -1 });
activitySchema.index({ idempotencyKey: 1 }, { unique: true });
activitySchema.index({ visitorId: 1, company: 1, sessionId: 1 });
activitySchema.index(
  { visitorId: 1, company: 1, sessionId: 1, eventType: 1 },
  {
    unique: true,
    partialFilterExpression: {
      eventType: {
        $in: [
          ACTIVITY_EVENT_TYPES.HOMEPAGE_VISIT,
          ACTIVITY_EVENT_TYPES.PRODUCT_VISIT,
          ACTIVITY_EVENT_TYPES.PRICING_VISIT,
        ],
      },
    },
  }
);

export const Activity = mongoose.models.Activity || mongoose.model('Activity', activitySchema);
