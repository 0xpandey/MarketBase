import { AppError } from '../../shared/AppError.js';

export const MAX_AI_QUESTION_LENGTH = 500;
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/g;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Strips ASCII control characters and normalizes whitespace safely.
 *
 * @param {string} value
 * @returns {string}
 */
export function sanitizeAiQuestion(value) {
  return value.replace(CONTROL_CHARS_RE, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Validates `POST /api/v1/ai/query` request body strictly.
 */
export function validateAiQueryBody(req, _res, next) {
  try {
    if (!isPlainObject(req.body)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Request body must be a JSON object.');
    }

    const keys = Object.keys(req.body);
    for (const key of keys) {
      if (key.startsWith('$') || key.includes('.')) {
        throw new AppError(400, 'VALIDATION_ERROR', `Invalid field "${key}".`);
      }
      if (key !== 'question') {
        throw new AppError(400, 'VALIDATION_ERROR', `Unexpected field "${key}".`, [
          { field: key, message: `Unexpected field "${key}".` },
        ]);
      }
    }

    if (typeof req.body.question !== 'string') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Question must be a non-empty string.', [
        { field: 'question', message: 'Question is required and must be a string.' },
      ]);
    }

    if (req.body.question.trim().length > MAX_AI_QUESTION_LENGTH) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Question must be at most ${MAX_AI_QUESTION_LENGTH} characters.`,
        [{ field: 'question', message: `Maximum length is ${MAX_AI_QUESTION_LENGTH} characters.` }]
      );
    }

    const cleaned = sanitizeAiQuestion(req.body.question);
    if (!cleaned) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Question must not be empty.', [
        { field: 'question', message: 'Question must not be empty.' },
      ]);
    }

    if (cleaned.length > MAX_AI_QUESTION_LENGTH) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        `Question must be at most ${MAX_AI_QUESTION_LENGTH} characters.`,
        [{ field: 'question', message: `Maximum length is ${MAX_AI_QUESTION_LENGTH} characters.` }]
      );
    }

    req.body = { question: cleaned };
    next();
  } catch (err) {
    next(err);
  }
}
