import mongoose from 'mongoose';

export const NOTIFICATION_TYPES = Object.freeze({
  HIGH_INTENT_COMPANY: 'high_intent_company',
  LEAD_ASSIGNED: 'lead_assigned',
  TASK_DUE_SOON: 'task_due_soon',
  LEAD_STATUS_CHANGED: 'lead_status_changed',
  CAMPAIGN_TARGET_REACHED: 'campaign_target_reached',
});

export const VALID_NOTIFICATION_TYPES = Object.freeze(Object.values(NOTIFICATION_TYPES));

export const NOTIFICATION_ENTITY_TYPES = Object.freeze({
  COMPANY: 'company',
  LEAD: 'lead',
  TASK: 'task',
  CAMPAIGN: 'campaign',
});

export const VALID_NOTIFICATION_ENTITY_TYPES = Object.freeze(
  Object.values(NOTIFICATION_ENTITY_TYPES)
);

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Notification recipient is required.'],
    },
    type: {
      type: String,
      enum: {
        values: VALID_NOTIFICATION_TYPES,
        message: 'Notification type is invalid.',
      },
      required: [true, 'Notification type is required.'],
    },
    title: {
      type: String,
      required: [true, 'Notification title is required.'],
      trim: true,
      minlength: [1, 'Notification title is required.'],
      maxlength: [160, 'Notification title must be at most 160 characters.'],
    },
    message: {
      type: String,
      required: [true, 'Notification message is required.'],
      trim: true,
      minlength: [1, 'Notification message is required.'],
      maxlength: [500, 'Notification message must be at most 500 characters.'],
    },
    entityType: {
      type: String,
      enum: {
        values: VALID_NOTIFICATION_ENTITY_TYPES,
        message: 'Entity type must be one of: company, lead, task, campaign.',
      },
      default: undefined,
    },
    entityId: {
      type: mongoose.Schema.Types.ObjectId,
      default: undefined,
    },
    deduplicationKey: {
      type: String,
      trim: true,
      maxlength: [200, 'Deduplication key must be at most 200 characters.'],
      default: undefined,
    },
    isRead: {
      type: Boolean,
      default: false,
      required: true,
    },
    readAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ deduplicationKey: 1 }, { unique: true, sparse: true });

export const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);
