import { useEffect, useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { USER_ROLES } from '../auth/roles.js';
import { queryAiAssistant } from './aiApi.js';

const MAX_QUESTION_LENGTH = 500;

function getSuggestedQuestions(role) {
  const base = [
    'Which jewellery companies should the sales team contact today, and why?',
    'Summarize my high-intent target accounts and recent activity.',
    'Which leads in my pipeline need follow-up right now?',
  ];

  if (role !== USER_ROLES.MARKETING_MANAGER) {
    base.push('Which tasks are overdue or due within the next 7 days?');
  }

  return base;
}

function getFallbackReasonLabel(reason) {
  switch (reason) {
    case 'gemini_unavailable':
      return 'Google Gemini is unavailable — using deterministic local summary.';
    case 'gemini_timeout':
      return 'Google Gemini timed out — using deterministic local summary.';
    case 'gemini_auth_error':
      return 'Google Gemini credentials could not be verified — using deterministic local summary.';
    case 'gemini_quota_exceeded':
      return 'Google Gemini quota or rate limit exceeded — using deterministic local summary.';
    case 'gemini_malformed_response':
    case 'gemini_bad_request':
    case 'gemini_tool_round_limit':
    case 'gemini_empty_response':
      return 'Google Gemini could not complete the request — using deterministic local summary.';
    case 'ollama_unavailable':
      return 'Local Ollama is unavailable — using deterministic local summary.';
    case 'ollama_timeout':
      return 'Local Ollama timed out — using deterministic local summary.';
    case 'ollama_malformed_response':
      return 'Local Ollama returned an invalid response — using deterministic local summary.';
    case 'ollama_tool_round_limit':
    case 'ollama_empty_response':
      return 'Local Ollama could not complete the request — using deterministic local summary.';
    case 'configured_fallback':
    default:
      return 'Deterministic local rule-based summary (no LLM used).';
  }
}

function getProviderBadgeLabel(result) {
  if (result.usedFallback || result.provider === 'fallback') {
    return 'Deterministic Fallback';
  }
  if (result.provider === 'gemini') {
    return `Gemini (${result.model || 'gemini-3.5-flash-lite'})`;
  }
  return `Ollama (${result.model || 'local'})`;
}

function getCitationTypeLabel(type) {
  switch (type) {
    case 'company':
      return 'Company';
    case 'activity':
      return 'Activity';
    case 'lead':
      return 'Lead';
    case 'task':
      return 'Task';
    default:
      return 'Record';
  }
}

/**
 * Optional AI Account Intelligence slide-over drawer.
 * Renders all responses as safe plain text and never modifies CRM records.
 */
export function AiAssistantDrawer({ isOpen, onClose, userRole }) {
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef(null);

  const [question, setQuestion] = useState('');
  const [status, setStatus] = useState('idle'); // idle | loading | success | unavailable | error
  const [errorMessage, setErrorMessage] = useState('');
  const [result, setResult] = useState(null);

  const suggestedQuestions = getSuggestedQuestions(userRole);

  useEffect(() => {
    if (!isOpen) return undefined;

    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 0);

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  async function submitQuestion(rawQuestion) {
    const trimmed = rawQuestion.trim();
    if (!trimmed) {
      setStatus('error');
      setErrorMessage('Please enter a question before submitting.');
      return;
    }
    if (trimmed.length > MAX_QUESTION_LENGTH) {
      setStatus('error');
      setErrorMessage(`Question must be ${MAX_QUESTION_LENGTH} characters or fewer.`);
      return;
    }

    setStatus('loading');
    setErrorMessage('');

    try {
      const data = await queryAiAssistant(trimmed);
      setResult(data);
      setStatus('success');
    } catch (err) {
      if (err?.status === 503 || err?.code === 'AI_UNAVAILABLE') {
        setStatus('unavailable');
        setErrorMessage(
          err?.message ||
            'AI Assistant is currently disabled or unavailable. All core MarketPulse CRM features remain fully operational.'
        );
      } else {
        setStatus('error');
        setErrorMessage(err?.message || 'Unable to process AI query. Please try again.');
      }
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    submitQuestion(question);
  }

  function handleSuggestionClick(suggestion) {
    setQuestion(suggestion);
    submitQuestion(suggestion);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-ink-primary/30"
        aria-hidden="true"
        onClick={onClose}
      />

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative z-10 flex h-full w-full max-w-[480px] flex-col bg-surface border-l border-hairline shadow-popover"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-hairline bg-surface">
          <div>
            <h2 id={titleId} className="text-[16px] font-semibold text-ink-primary">
              AI Account Intelligence
            </h2>
            <p className="text-[12px] text-ink-secondary">
              Read-only insights grounded in your authorized CRM data
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Assistant"
            className="inline-flex h-8 w-8 items-center justify-center rounded-control border border-hairline text-ink-secondary hover:bg-subtle hover:text-ink-primary"
          >
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-canvas">
          {/* Question form */}
          <form onSubmit={handleSubmit} className="bg-surface border border-hairline rounded-card p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label htmlFor={inputId} className="text-[12.5px] font-medium text-ink-primary">
                Ask about accounts, intent, leads, or tasks
              </label>
              <span
                className={`text-[11.5px] tabular-nums ${
                  question.length > MAX_QUESTION_LENGTH ? 'text-red-600 font-semibold' : 'text-ink-muted'
                }`}
              >
                {question.length} / {MAX_QUESTION_LENGTH}
              </span>
            </div>

            <textarea
              id={inputId}
              ref={inputRef}
              rows={3}
              maxLength={MAX_QUESTION_LENGTH}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="e.g., Which jewellery companies should the sales team contact today, and why?"
              className="w-full rounded-control border border-strong bg-surface px-3 py-2 text-[13px] text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-1 focus:ring-brand-primary"
            />

            <div className="flex items-center justify-between gap-2">
              <span className="text-[11.5px] text-ink-muted">
                Read-only · Never modifies CRM records
              </span>
              <button
                type="submit"
                disabled={status === 'loading'}
                className="h-8 px-3.5 rounded-control bg-brand-primary text-white text-[12.5px] font-medium hover:opacity-95 disabled:opacity-60"
              >
                {status === 'loading' ? 'Analyzing...' : 'Ask Assistant'}
              </button>
            </div>
          </form>

          {/* Suggested questions */}
          <div className="space-y-2">
            <p className="text-[11.5px] font-medium uppercase tracking-[0.04em] text-ink-muted">
              Suggested Questions
            </p>
            <div className="flex flex-col gap-1.5">
              {suggestedQuestions.map((item) => (
                <button
                  key={item}
                  type="button"
                  disabled={status === 'loading'}
                  onClick={() => handleSuggestionClick(item)}
                  className="text-left px-3 py-2 rounded-control border border-hairline bg-surface text-[12.5px] text-ink-secondary hover:bg-subtle hover:text-ink-primary disabled:opacity-60"
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          {/* Empty / initial state */}
          {status === 'idle' && (
            <div className="bg-surface border border-hairline rounded-card p-4 text-[13px] text-ink-secondary">
              Select a suggested question or ask your own to inspect high-intent accounts, recent
              activity, leads, and upcoming tasks within your role&apos;s permissions.
            </div>
          )}

          {/* Loading state */}
          {status === 'loading' && (
            <div
              role="status"
              aria-label="Analyzing authorized CRM records"
              className="bg-surface border border-hairline rounded-card p-4 space-y-2.5 animate-pulse"
            >
              <div className="h-3.5 w-40 bg-subtle rounded" />
              <div className="h-3 w-full bg-subtle rounded" />
              <div className="h-3 w-5/6 bg-subtle rounded" />
              <div className="h-3 w-2/3 bg-subtle rounded" />
            </div>
          )}

          {/* Provider unavailable state (503) */}
          {status === 'unavailable' && (
            <div
              role="status"
              className="bg-surface border border-amber-300 rounded-card p-4 space-y-2"
            >
              <div className="flex items-center gap-2">
                <span className="inline-flex px-2 py-0.5 rounded-control bg-amber-100 text-amber-800 text-[11px] font-semibold">
                  AI Unavailable
                </span>
                <span className="text-[13px] font-medium text-ink-primary">
                  Optional AI Assistant is disabled
                </span>
              </div>
              <p className="text-[12.5px] text-ink-secondary">{errorMessage}</p>
            </div>
          )}

          {/* Error state */}
          {status === 'error' && (
            <div
              role="alert"
              className="bg-surface border border-red-300 rounded-card p-4 space-y-2"
            >
              <p className="text-[13px] font-medium text-red-700">{errorMessage}</p>
              {question.trim() && (
                <button
                  type="button"
                  onClick={() => submitQuestion(question)}
                  className="h-7 px-3 rounded-control border border-strong bg-surface text-[12px] font-medium text-ink-primary hover:bg-subtle"
                >
                  Retry
                </button>
              )}
            </div>
          )}

          {/* Success state */}
          {status === 'success' && result && (
            <div className="space-y-4">
              {result.usedFallback && (
                <div
                  data-testid="ai-fallback-indicator"
                  className="bg-brand-tint border border-brand-primary/30 rounded-card px-3.5 py-2.5 text-[12px] text-brand-primary"
                >
                  <p className="font-semibold">Deterministic Local Fallback Active</p>
                  <p className="text-ink-secondary mt-0.5">
                    {getFallbackReasonLabel(result.fallbackReason)}
                  </p>
                </div>
              )}

              <div className="bg-surface border border-hairline rounded-card p-4 space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-hairline pb-2">
                  <span className="text-[12px] font-semibold text-ink-primary">
                    Assistant Response
                  </span>
                  <span className="px-2 py-0.5 rounded-control bg-subtle border border-hairline text-[11px] font-medium text-ink-secondary">
                    {getProviderBadgeLabel(result)}
                  </span>
                </div>

                {/* Safe plain-text rendering — never dangerouslySetInnerHTML */}
                <p
                  data-testid="ai-answer-text"
                  className="text-[13px] leading-[20px] text-ink-primary whitespace-pre-wrap break-words"
                >
                  {result.answer}
                </p>

                <p className="text-[11.5px] text-ink-muted pt-1 border-t border-hairline">
                  {result.disclaimer ||
                    'Read-only analysis grounded in authorized MarketPulse records. No CRM records were modified.'}
                </p>
              </div>

              {/* Source references */}
              <div className="bg-surface border border-hairline rounded-card p-4 space-y-2.5">
                <h3 className="text-[12.5px] font-semibold text-ink-primary">
                  Source References ({result.citations?.length || 0})
                </h3>
                {!result.citations || result.citations.length === 0 ? (
                  <p className="text-[12px] text-ink-muted">
                    No matching CRM records were cited for this response.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {result.citations.map((citation) => (
                      <li
                        key={`${citation.type}:${citation.id}`}
                        className="flex items-center justify-between gap-2 rounded-control border border-hairline bg-canvas px-3 py-2 text-[12px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.5 rounded bg-subtle border border-hairline text-[10.5px] font-medium text-ink-secondary">
                              {getCitationTypeLabel(citation.type)}
                            </span>
                            <span className="font-medium text-ink-primary truncate">
                              {citation.label}
                            </span>
                          </div>
                          {citation.sublabel && (
                            <p className="text-[11px] text-ink-muted truncate mt-0.5">
                              {citation.sublabel}
                            </p>
                          )}
                        </div>
                        {citation.link && (
                          <Link
                            to={citation.link}
                            onClick={onClose}
                            className="shrink-0 text-[11.5px] font-medium text-brand-primary hover:underline"
                          >
                            View
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
