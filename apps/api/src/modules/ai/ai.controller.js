import { sendSuccess } from '../../shared/response.js';
import { queryAiAssistant } from './ai.service.js';

/**
 * Creates the AI controller bound to validated runtime configuration.
 *
 * @param {{ config: object }} options
 */
export function createAiController({ config }) {
  return {
    async query(req, res, next) {
      try {
        const result = await queryAiAssistant(req.user, req.body, { config });
        return sendSuccess(res, 200, result);
      } catch (err) {
        return next(err);
      }
    },
  };
}
