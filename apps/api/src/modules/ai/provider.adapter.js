export const AI_PROVIDERS = Object.freeze({
  NONE: 'none',
  FALLBACK: 'fallback',
  OLLAMA: 'ollama',
  GEMINI: 'gemini',
});

const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_MAX_RETRIES = 1;
const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stripUnsupportedSchemaFields(schema) {
  if (!isPlainObject(schema)) {
    return schema;
  }
  const cleaned = {};
  for (const [key, val] of Object.entries(schema)) {
    if (key === 'additionalProperties') {
      continue;
    }
    if (key === 'properties' && isPlainObject(val)) {
      const nextProps = {};
      for (const [propKey, propVal] of Object.entries(val)) {
        nextProps[propKey] = stripUnsupportedSchemaFields(propVal);
      }
      cleaned.properties = nextProps;
    } else if (key === 'items' && isPlainObject(val)) {
      cleaned.items = stripUnsupportedSchemaFields(val);
    } else {
      cleaned[key] = val;
    }
  }
  return cleaned;
}

function toGeminiFunctionDeclarations(tools) {
  if (!Array.isArray(tools) || tools.length === 0) {
    return [];
  }
  return tools
    .filter((t) => isPlainObject(t) && isPlainObject(t.function) && typeof t.function.name === 'string')
    .map((t) => ({
      name: t.function.name,
      description: t.function.description || '',
      parameters: stripUnsupportedSchemaFields(t.function.parameters || { type: 'object', properties: {} }),
    }));
}

function parseToolContentForGemini(rawContent) {
  if (isPlainObject(rawContent)) {
    return rawContent;
  }
  if (typeof rawContent === 'string') {
    try {
      const parsed = JSON.parse(rawContent);
      return isPlainObject(parsed) ? parsed : { output: parsed };
    } catch {
      return { output: rawContent };
    }
  }
  return { output: rawContent ?? null };
}

function toGeminiContents(chatMessages) {
  const contents = [];
  let pendingToolParts = [];

  function flushPendingToolParts() {
    if (pendingToolParts.length > 0) {
      contents.push({ role: 'user', parts: pendingToolParts });
      pendingToolParts = [];
    }
  }

  for (const msg of chatMessages) {
    if (!isPlainObject(msg) || msg.role === 'system') {
      continue;
    }

    if (msg.role === 'tool') {
      pendingToolParts.push({
        functionResponse: {
          name: typeof msg.name === 'string' ? msg.name : 'unknown_tool',
          response: parseToolContentForGemini(msg.content),
        },
      });
      continue;
    }

    flushPendingToolParts();

    if (msg.role === 'user') {
      contents.push({
        role: 'user',
        parts: [{ text: typeof msg.content === 'string' ? msg.content : String(msg.content ?? '') }],
      });
    } else if (msg.role === 'assistant') {
      const parts = [];
      if (typeof msg.content === 'string' && msg.content.length > 0) {
        parts.push({ text: msg.content });
      }
      if (Array.isArray(msg.tool_calls)) {
        for (const call of msg.tool_calls) {
          if (isPlainObject(call) && isPlainObject(call.function)) {
            const part = {
              functionCall: {
                name: call.function.name,
                args: isPlainObject(call.function.arguments) ? call.function.arguments : {},
              },
            };
            if (typeof call.thoughtSignature === 'string' && call.thoughtSignature) {
              part.thoughtSignature = call.thoughtSignature;
            }
            parts.push(part);
          }
        }
      }
      if (parts.length > 0) {
        contents.push({ role: 'model', parts });
      }
    }
  }

  flushPendingToolParts();
  return contents;
}

function parseOllamaToolCalls(rawToolCalls) {
  if (rawToolCalls === undefined || rawToolCalls === null) {
    return { valid: true, toolCalls: [] };
  }
  if (!Array.isArray(rawToolCalls)) {
    return { valid: false, toolCalls: [] };
  }

  const parsedCalls = [];
  for (const call of rawToolCalls) {
    if (!isPlainObject(call) || !isPlainObject(call.function)) {
      return { valid: false, toolCalls: [] };
    }
    const name = call.function.name;
    if (typeof name !== 'string' || !name.trim()) {
      return { valid: false, toolCalls: [] };
    }

    let args = call.function.arguments;
    if (args === undefined || args === null) {
      args = {};
    } else if (typeof args === 'string') {
      try {
        args = JSON.parse(args);
      } catch {
        return { valid: false, toolCalls: [] };
      }
    }

    if (!isPlainObject(args)) {
      return { valid: false, toolCalls: [] };
    }

    parsedCalls.push({
      id: typeof call.id === 'string' ? call.id : undefined,
      name: name.trim(),
      arguments: args,
    });
  }

  return { valid: true, toolCalls: parsedCalls };
}

function parseOllamaResponse(payload) {
  if (!isPlainObject(payload) || !isPlainObject(payload.message)) {
    return { valid: false, reason: 'ollama_malformed_response' };
  }

  const content =
    payload.message.content === undefined || payload.message.content === null
      ? ''
      : payload.message.content;

  if (typeof content !== 'string') {
    return { valid: false, reason: 'ollama_malformed_response' };
  }

  const { valid: validCalls, toolCalls } = parseOllamaToolCalls(payload.message.tool_calls);
  if (!validCalls) {
    return { valid: false, reason: 'ollama_malformed_response' };
  }

  return {
    valid: true,
    content,
    toolCalls,
  };
}

function parseGeminiResponse(payload) {
  if (!isPlainObject(payload)) {
    return { valid: false, reason: 'gemini_malformed_response' };
  }

  if (!Array.isArray(payload.candidates) || payload.candidates.length === 0) {
    return { valid: false, reason: 'gemini_malformed_response' };
  }

  const candidate = payload.candidates[0];
  if (!isPlainObject(candidate) || !isPlainObject(candidate.content) || !Array.isArray(candidate.content.parts)) {
    return { valid: false, reason: 'gemini_malformed_response' };
  }

  const textChunks = [];
  const toolCalls = [];

  for (const part of candidate.content.parts) {
    if (!isPlainObject(part)) {
      return { valid: false, reason: 'gemini_malformed_response' };
    }

    if (part.text !== undefined) {
      if (typeof part.text !== 'string') {
        return { valid: false, reason: 'gemini_malformed_response' };
      }
      textChunks.push(part.text);
    }

    if (part.functionCall !== undefined) {
      if (!isPlainObject(part.functionCall)) {
        return { valid: false, reason: 'gemini_malformed_response' };
      }
      const name = part.functionCall.name;
      if (typeof name !== 'string' || !name.trim()) {
        return { valid: false, reason: 'gemini_malformed_response' };
      }
      const rawArgs = part.functionCall.args;
      const args = rawArgs === undefined || rawArgs === null ? {} : rawArgs;
      if (!isPlainObject(args)) {
        return { valid: false, reason: 'gemini_malformed_response' };
      }
      toolCalls.push({
        name: name.trim(),
        arguments: args,
        ...(typeof part.thoughtSignature === 'string' && part.thoughtSignature
          ? { thoughtSignature: part.thoughtSignature }
          : {}),
      });
    }
  }

  return {
    valid: true,
    content: textChunks.join('\n').trim(),
    toolCalls,
  };
}

/**
 * Creates a provider-independent AI adapter exposing `generateWithTools({ systemPrompt, userPrompt, tools, messages })`.
 *
 * @param {{
 *   aiProvider?: 'none' | 'fallback' | 'ollama' | 'gemini',
 *   ollamaBaseUrl?: string,
 *   ollamaModel?: string,
 *   geminiApiKey?: string,
 *   geminiModel?: string,
 *   geminiBaseUrl?: string,
 *   aiTimeoutMs?: number,
 *   aiMaxRetries?: number,
 *   fetchFn?: typeof fetch
 * }} [options]
 */
export function createAiProviderAdapter({
  aiProvider = AI_PROVIDERS.NONE,
  ollamaBaseUrl = 'http://localhost:11434',
  ollamaModel = 'llama3.1',
  geminiApiKey = undefined,
  geminiModel = 'gemini-3.5-flash-lite',
  geminiBaseUrl = DEFAULT_GEMINI_BASE_URL,
  aiTimeoutMs = DEFAULT_TIMEOUT_MS,
  aiMaxRetries = DEFAULT_MAX_RETRIES,
  fetchFn = globalThis.fetch,
} = {}) {
  const normalizedProvider = Object.values(AI_PROVIDERS).includes(aiProvider)
    ? aiProvider
    : AI_PROVIDERS.NONE;
  const timeoutMs = Number.isInteger(aiTimeoutMs) && aiTimeoutMs > 0 ? aiTimeoutMs : DEFAULT_TIMEOUT_MS;
  const maxRetries =
    Number.isInteger(aiMaxRetries) && aiMaxRetries >= 0 ? Math.min(aiMaxRetries, 3) : DEFAULT_MAX_RETRIES;

  async function executeJsonPost(url, headers, requestBody, providerPrefix) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });

      if (!response.ok) {
        const err = new Error(`${providerPrefix} returned HTTP ${response.status}`);
        err.httpStatus = response.status;
        if (response.status === 401 || response.status === 403) {
          err.reason = `${providerPrefix}_auth_error`;
          err.retryable = false;
        } else if (response.status === 429) {
          err.reason = `${providerPrefix}_quota_exceeded`;
          err.retryable = false;
        } else if (response.status >= 400 && response.status < 500) {
          err.reason = `${providerPrefix}_bad_request`;
          err.retryable = false;
        } else {
          err.reason = `${providerPrefix}_unavailable`;
          err.retryable = true;
        }
        throw err;
      }

      try {
        return await response.json();
      } catch {
        const err = new Error(`${providerPrefix} returned invalid JSON.`);
        err.reason = `${providerPrefix}_malformed_response`;
        err.retryable = false;
        throw err;
      }
    } catch (err) {
      if (err?.name === 'AbortError') {
        const timeoutErr = new Error(`${providerPrefix} request timed out.`);
        timeoutErr.reason = `${providerPrefix}_timeout`;
        timeoutErr.retryable = true;
        throw timeoutErr;
      }
      if (err && typeof err.retryable !== 'boolean') {
        err.reason = `${providerPrefix}_unavailable`;
        err.retryable = true;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  async function runWithBoundedRetry(executor, providerPrefix) {
    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      try {
        return { ok: true, payload: await executor() };
      } catch (err) {
        lastErr = err;
        if (!err?.retryable || attempt >= maxRetries) {
          break;
        }
      }
    }

    return {
      ok: false,
      reason: lastErr?.reason || `${providerPrefix}_unavailable`,
    };
  }

  return {
    provider: normalizedProvider,

    /**
     * Uniform provider interface for tool-enabled generation.
     *
     * @param {{
     *   systemPrompt: string,
     *   userPrompt: string,
     *   tools?: Array<object>,
     *   messages?: Array<object>
     * }} params
     */
    async generateWithTools({ systemPrompt, userPrompt, tools = [], messages = undefined }) {
      if (normalizedProvider === AI_PROVIDERS.NONE) {
        return {
          provider: AI_PROVIDERS.NONE,
          model: null,
          available: false,
          content: null,
          toolCalls: [],
          usedFallback: false,
          reason: 'ai_disabled',
        };
      }

      if (normalizedProvider === AI_PROVIDERS.FALLBACK) {
        return {
          provider: AI_PROVIDERS.FALLBACK,
          model: 'deterministic-local',
          available: true,
          content: null,
          toolCalls: [],
          usedFallback: true,
          reason: 'configured_fallback',
        };
      }

      const chatMessages =
        Array.isArray(messages) && messages.length > 0
          ? messages
          : [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ];

      if (normalizedProvider === AI_PROVIDERS.GEMINI) {
        if (!geminiApiKey || typeof geminiApiKey !== 'string' || !geminiApiKey.trim()) {
          return {
            provider: AI_PROVIDERS.GEMINI,
            model: geminiModel,
            available: false,
            content: null,
            toolCalls: [],
            usedFallback: false,
            reason: 'gemini_auth_error',
          };
        }

        if (typeof fetchFn !== 'function') {
          return {
            provider: AI_PROVIDERS.GEMINI,
            model: geminiModel,
            available: false,
            content: null,
            toolCalls: [],
            usedFallback: false,
            reason: 'gemini_unavailable',
          };
        }

        const declarations = toGeminiFunctionDeclarations(tools);
        const geminiUrl = `${geminiBaseUrl.replace(/\/+$/, '')}/models/${encodeURIComponent(
          geminiModel
        )}:generateContent`;

        const geminiBody = {
          systemInstruction: {
            parts: [{ text: systemPrompt || '' }],
          },
          contents: toGeminiContents(chatMessages),
          ...(declarations.length > 0 ? { tools: [{ functionDeclarations: declarations }] } : {}),
          generationConfig: {
            temperature: 0.1,
          },
        };

        const outcome = await runWithBoundedRetry(
          () =>
            executeJsonPost(
              geminiUrl,
              {
                'Content-Type': 'application/json',
                'x-goog-api-key': geminiApiKey.trim(),
              },
              geminiBody,
              'gemini'
            ),
          'gemini'
        );

        if (!outcome.ok) {
          return {
            provider: AI_PROVIDERS.GEMINI,
            model: geminiModel,
            available: false,
            content: null,
            toolCalls: [],
            usedFallback: false,
            reason: outcome.reason,
          };
        }

        const parsed = parseGeminiResponse(outcome.payload);
        if (!parsed.valid) {
          return {
            provider: AI_PROVIDERS.GEMINI,
            model: geminiModel,
            available: false,
            content: null,
            toolCalls: [],
            usedFallback: false,
            reason: parsed.reason,
          };
        }

        return {
          provider: AI_PROVIDERS.GEMINI,
          model: geminiModel,
          available: true,
          content: parsed.content,
          toolCalls: parsed.toolCalls,
          usedFallback: false,
        };
      }

      if (typeof fetchFn !== 'function') {
        return {
          provider: AI_PROVIDERS.OLLAMA,
          model: ollamaModel,
          available: false,
          content: null,
          toolCalls: [],
          usedFallback: false,
          reason: 'ollama_unavailable',
        };
      }

      const ollamaBody = {
        model: ollamaModel,
        stream: false,
        messages: chatMessages,
        tools,
        options: {
          temperature: 0.1,
        },
      };

      const outcome = await runWithBoundedRetry(
        () =>
          executeJsonPost(
            `${ollamaBaseUrl.replace(/\/+$/, '')}/api/chat`,
            { 'Content-Type': 'application/json' },
            ollamaBody,
            'ollama'
          ),
        'ollama'
      );

      if (!outcome.ok) {
        return {
          provider: AI_PROVIDERS.OLLAMA,
          model: ollamaModel,
          available: false,
          content: null,
          toolCalls: [],
          usedFallback: false,
          reason: outcome.reason,
        };
      }

      const parsed = parseOllamaResponse(outcome.payload);
      if (!parsed.valid) {
        return {
          provider: AI_PROVIDERS.OLLAMA,
          model: ollamaModel,
          available: false,
          content: null,
          toolCalls: [],
          usedFallback: false,
          reason: parsed.reason,
        };
      }

      return {
        provider: AI_PROVIDERS.OLLAMA,
        model: ollamaModel,
        available: true,
        content: parsed.content,
        toolCalls: parsed.toolCalls,
        usedFallback: false,
      };
    },
  };
}
