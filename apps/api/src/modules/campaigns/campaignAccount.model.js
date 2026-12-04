import mongoose from 'mongoose';

export const ENROLLMENT_STATUSES = Object.freeze({
  TARGETED: 'targeted',
  ENGAGED: 'engaged',
  CONVERTED: 'converted',
  EXCLUDED: 'excluded',
});

export const VALID_ENROLLMENT_STATUSES = Object.freeze(Object.values(ENROLLMENT_STATUSES));

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const campaignAccountSchema = new mongoose.Schema(
  {
    campaign: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Campaign',
      required: [true, 'Campaign reference is required.'],
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company reference is required.'],
    },
    enrollmentStatus: {
      type: String,
      enum: {
        values: VALID_ENROLLMENT_STATUSES,
        message: 'Enrollment status must be one of: targeted, engaged, converted, excluded.',
      },
      default: ENROLLMENT_STATUSES.TARGETED,
      required: [true, 'Enrollment status is required.'],
    },
    addedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'AddedBy user reference is required.'],
    },
    addedAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    timestamps: true,
    strict: 'throw',
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  }
);

campaignAccountSchema.index({ campaign: 1, company: 1 }, { unique: true });
campaignAccountSchema.index({ company: 1 });
campaignAccountSchema.index({ campaign: 1, enrollmentStatus: 1 });

export const CampaignAccount = mongoose.model('CampaignAccount', campaignAccountSchema);
