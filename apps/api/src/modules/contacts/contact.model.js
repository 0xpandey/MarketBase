import mongoose from 'mongoose';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(value) {
  if (typeof value !== 'string') {
    return false;
  }
  const normalized = value.trim().toLowerCase();
  return normalized.length > 0 && normalized.length <= 254 && EMAIL_REGEX.test(normalized);
}

function stripVersion(_doc, ret) {
  delete ret.__v;
  return ret;
}

const contactSchema = new mongoose.Schema(
  {
    company: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Company',
      required: [true, 'Company is required.'],
    },
    firstName: {
      type: String,
      required: [true, 'First name is required.'],
      trim: true,
      minlength: [1, 'First name is required.'],
      maxlength: [100, 'First name must be at most 100 characters.'],
    },
    lastName: {
      type: String,
      required: [true, 'Last name is required.'],
      trim: true,
      minlength: [1, 'Last name is required.'],
      maxlength: [100, 'Last name must be at most 100 characters.'],
    },
    email: {
      type: String,
      required: [true, 'Email is required.'],
      lowercase: true,
      trim: true,
      maxlength: [254, 'Email must be at most 254 characters.'],
      validate: {
        validator: isValidEmail,
        message: 'Email must be a valid email address.',
      },
    },
    phone: {
      type: String,
      trim: true,
      maxlength: [40, 'Phone must be at most 40 characters.'],
      default: undefined,
    },
    jobTitle: {
      type: String,
      trim: true,
      maxlength: [120, 'Job title must be at most 120 characters.'],
      default: undefined,
    },
    department: {
      type: String,
      trim: true,
      maxlength: [100, 'Department must be at most 100 characters.'],
      default: undefined,
    },
    isPrimary: {
      type: Boolean,
      default: false,
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Contact owner is required.'],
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

contactSchema.index({ company: 1, email: 1 }, { unique: true });
contactSchema.index({ owner: 1, isArchived: 1 });
contactSchema.index({ company: 1, isArchived: 1 });
contactSchema.index(
  { company: 1, isPrimary: 1 },
  {
    unique: true,
    partialFilterExpression: { isPrimary: true, isArchived: false },
  }
);

export const Contact = mongoose.models.Contact || mongoose.model('Contact', contactSchema);
