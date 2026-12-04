import mongoose from 'mongoose';

export const REFRESH_TOKEN_REVOCATION_REASONS = Object.freeze({
  LOGOUT: 'logout',
  ROTATED: 'rotated',
  REUSE_DETECTED: 'reuse_detected',
  PASSWORD_CHANGE: 'password_change',
  ACCOUNT_DEACTIVATED: 'account_deactivated',
  ADMIN_REVOKED: 'admin_revoked',
});

export const VALID_REVOCATION_REASONS = Object.freeze(
  Object.values(REFRESH_TOKEN_REVOCATION_REASONS)
);

const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/;

const refreshTokenSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User reference is required.'],
    },
    tokenHash: {
      type: String,
      required: [true, 'Token hash is required.'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [SHA256_HEX_REGEX, 'tokenHash must be a valid 64-character SHA-256 hex digest.'],
    },
    familyId: {
      type: String,
      required: [true, 'Family ID is required.'],
      trim: true,
      minlength: [1, 'Family ID is required.'],
      maxlength: [64, 'familyId must be at most 64 characters.'],
    },
    isRevoked: {
      type: Boolean,
      default: false,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      enum: {
        values: VALID_REVOCATION_REASONS,
        message: 'Invalid refresh token revocation reason.',
      },
    },
    replacedByTokenHash: {
      type: String,
      lowercase: true,
      trim: true,
      match: [
        SHA256_HEX_REGEX,
        'replacedByTokenHash must be a valid 64-character SHA-256 hex digest.',
      ],
    },
    expiresAt: {
      type: Date,
      required: [true, 'Expiry date is required.'],
    },
    createdByIp: {
      type: String,
      trim: true,
      maxlength: [45, 'createdByIp must be at most 45 characters.'],
    },
    userAgent: {
      type: String,
      trim: true,
      maxlength: [512, 'userAgent must be at most 512 characters.'],
    },
  },
  {
    timestamps: true,
    strict: 'throw',
  }
);

refreshTokenSchema.index({ user: 1, isRevoked: 1 });
refreshTokenSchema.index({ familyId: 1 });
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const RefreshToken =
  mongoose.models.RefreshToken || mongoose.model('RefreshToken', refreshTokenSchema);
