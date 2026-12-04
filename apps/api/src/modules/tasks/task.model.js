import mongoose from 'mongoose';

export const TASK_STATUSES = Object.freeze({
  PENDING: 'pending',
  IN_PROGRESS: 'in_progress',
  COMPLETED: 'completed',
});

export const VALID_TASK_STATUSES = Object.freeze(Object.values(TASK_STATUSES));

export const TASK_PRIORITIES = Object.freeze({
  LOW: 'low',
  MEDIUM: 'medium',
  HIGH: 'high',
});

export const VALID_TASK_PRIORITIES = Object.freeze(Object.values(TASK_PRIORITIES));

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'Task title is required.'],
      trim: true,
      minlength: [1, 'Task title is required.'],
      maxlength: [160, 'Task title must be at most 160 characters.'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [1000, 'Description must be at most 1000 characters.'],
      default: '',
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Assigned user is required.'],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Creator user is required.'],
    },
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      default: null,
    },
    lead: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lead',
      default: null,
    },
    dueDate: {
      type: Date,
      required: [true, 'Due date is required.'],
    },
    priority: {
      type: String,
      enum: {
        values: VALID_TASK_PRIORITIES,
        message: 'Priority must be one of: low, medium, high.',
      },
      default: TASK_PRIORITIES.MEDIUM,
      required: true,
    },
    status: {
      type: String,
      enum: {
        values: VALID_TASK_STATUSES,
        message: 'Status must be one of: pending, in_progress, completed.',
      },
      default: TASK_STATUSES.PENDING,
      required: true,
    },
    completedAt: {
      type: Date,
      default: null,
    },
    isArchived: {
      type: Boolean,
      default: false,
      required: true,
    },
  },
  {
    timestamps: true,
    toJSON: { transform: stripVersion },
    toObject: { transform: stripVersion },
  }
);

taskSchema.pre('validate', function validateLinkedEntity() {
  if (!this.company && !this.lead) {
    this.invalidate('company', 'At least one of company or lead is required.');
  }
});

taskSchema.index({ assignedTo: 1, status: 1, dueDate: 1 });
taskSchema.index({ status: 1, dueDate: 1 });
taskSchema.index({ company: 1 });
taskSchema.index({ lead: 1 });
taskSchema.index({ createdBy: 1, status: 1, dueDate: 1 });

export const Task = mongoose.models.Task || mongoose.model('Task', taskSchema);
