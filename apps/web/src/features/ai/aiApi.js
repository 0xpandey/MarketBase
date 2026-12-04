import { apiClient } from '../../services/apiClient.js';

/**
 * Submits a question to the optional AI Account Intelligence endpoint.
 *
 * @param {string} question
 * @param {typeof apiClient} [client]
 */
export async function queryAiAssistant(question, client = apiClient) {
  const res = await client.post('/ai/query', { question });
  return res.data;
}
