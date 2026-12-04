import { useRef, useState } from 'react';
import { useDemoTracking } from '../tracking/DemoContext.jsx';
import { generateUuid, submitContactEnquiry } from '../tracking/tracker.js';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const INITIAL_FORM = {
  contactName: '',
  contactEmail: '',
  companyName: '',
  enquirySubject: '',
  enquiryMessage: '',
};

/**
 * NexusERP Contact Sales page with strict client validation, idempotent retries,
 * and honest Demo Company / corporate email-domain attribution.
 */
export function ContactPage() {
  const { selectedCompanyId, visitorId, sessionId } = useDemoTracking();
  const [form, setForm] = useState(INITIAL_FORM);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [successInfo, setSuccessInfo] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const pendingKeyRef = useRef('');

  function updateField(name, value) {
    setForm((prev) => ({ ...prev, [name]: value }));
    setFieldErrors((prev) => {
      if (!prev[name]) return prev;
      const next = { ...prev };
      delete next[name];
      return next;
    });
    // Reset idempotency key if user edits the form after a failed attempt
    pendingKeyRef.current = '';
  }

  function validateClient() {
    const errors = {};
    if (!form.contactName.trim()) {
      errors.contactName = 'Full name is required.';
    } else if (form.contactName.trim().length > 100) {
      errors.contactName = 'Full name must be at most 100 characters.';
    }

    const email = form.contactEmail.trim();
    if (!email || !EMAIL_REGEX.test(email)) {
      errors.contactEmail = 'Please enter a valid work email address.';
    }

    if (!selectedCompanyId && !form.companyName.trim()) {
      errors.companyName = 'Company name is required when no demo company is selected.';
    } else if (form.companyName.trim().length > 150) {
      errors.companyName = 'Company name must be at most 150 characters.';
    }

    if (form.enquirySubject.trim().length > 150) {
      errors.enquirySubject = 'Enquiry topic must be at most 150 characters.';
    }

    if (form.enquiryMessage.trim().length > 1000) {
      errors.enquiryMessage = 'Message must be at most 1000 characters.';
    }

    return errors;
  }

  async function submitEnquiry() {
    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsSubmitting(true);
    setFormError('');
    setFieldErrors({});
    setSuccessInfo(null);

    if (!pendingKeyRef.current) {
      pendingKeyRef.current = generateUuid();
    }

    try {
      const data = await submitContactEnquiry({
        contactName: form.contactName.trim(),
        contactEmail: form.contactEmail.trim(),
        companyName: form.companyName.trim() || undefined,
        enquirySubject: form.enquirySubject.trim() || undefined,
        enquiryMessage: form.enquiryMessage.trim() || undefined,
        demoCompanyId: selectedCompanyId || undefined,
        idempotencyKey: pendingKeyRef.current,
        visitorId,
        sessionId,
        pageUrl: '/contact',
      });

      pendingKeyRef.current = '';
      setSuccessInfo({
        isVerifiedCompany: Boolean(data?.isVerifiedCompany),
        deduplicated: Boolean(data?.deduplicated),
      });
      setForm(INITIAL_FORM);
    } catch (err) {
      if (Array.isArray(err?.details) && err.details.length > 0) {
        const mapped = {};
        for (const item of err.details) {
          const key = String(item.field || '').replace(/^metadata\./, '');
          if (key) {
            mapped[key] = item.message;
          }
        }
        setFieldErrors(mapped);
      }

      if (err?.status === 429) {
        setFormError('Too many requests. Please wait a moment and retry your enquiry.');
      } else {
        setFormError(err?.message || 'Unable to submit enquiry. Please retry.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    submitEnquiry();
  }

  return (
    <div className="max-w-3xl mx-auto py-14 px-4 sm:px-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-erp-navy">
        Request a Demo &amp; Sales Consultation
      </h1>
      <p className="mt-2 text-[15px] text-erp-slate">
        Speak with a NexusERP solutions architect about your manufacturing and inventory workflows.
      </p>

      {successInfo && (
        <div
          role="status"
          className="mt-6 rounded-card border border-emerald-200 bg-emerald-50 p-4 text-[13px] text-emerald-900 space-y-1"
        >
          <p className="font-semibold">
            {successInfo.deduplicated
              ? 'Your enquiry was already received.'
              : 'Thank you! Your sales enquiry has been submitted.'}
          </p>
          <p>
            {successInfo.isVerifiedCompany
              ? 'Your enquiry has been matched to your company account and routed to your account representative.'
              : 'Your enquiry has been logged for Sales Manager review and verification.'}
          </p>
        </div>
      )}

      {formError && (
        <div
          role="alert"
          className="mt-6 rounded-card border border-red-200 bg-red-50 p-4 flex flex-wrap items-center justify-between gap-3 text-[13px] text-red-900"
        >
          <span>{formError}</span>
          <button
            type="button"
            onClick={submitEnquiry}
            disabled={isSubmitting}
            className="px-3 py-1 rounded-control border border-red-300 bg-white text-[12px] font-medium text-red-900 hover:bg-red-50"
          >
            Retry
          </button>
        </div>
      )}

      <form
        noValidate
        onSubmit={handleSubmit}
        className="mt-8 bg-erp-section border border-erp-border rounded-card p-6 space-y-4"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="contactName" className="block text-[13px] font-medium text-erp-navy">
              Full Name <span className="text-red-700">*</span>
            </label>
            <input
              id="contactName"
              name="contactName"
              type="text"
              required
              value={form.contactName}
              onChange={(e) => updateField('contactName', e.target.value)}
              placeholder="Priya Shah"
              className="mt-1 w-full h-9 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-navy"
            />
            {fieldErrors.contactName && (
              <p className="mt-1 text-[12px] text-red-700">{fieldErrors.contactName}</p>
            )}
          </div>

          <div>
            <label htmlFor="contactEmail" className="block text-[13px] font-medium text-erp-navy">
              Work Email <span className="text-red-700">*</span>
            </label>
            <input
              id="contactEmail"
              name="contactEmail"
              type="email"
              required
              value={form.contactEmail}
              onChange={(e) => updateField('contactEmail', e.target.value)}
              placeholder="priya@company.com"
              className="mt-1 w-full h-9 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-navy"
            />
            {fieldErrors.contactEmail && (
              <p className="mt-1 text-[12px] text-red-700">{fieldErrors.contactEmail}</p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="companyName" className="block text-[13px] font-medium text-erp-navy">
              Company Name {!selectedCompanyId && <span className="text-red-700">*</span>}
            </label>
            <input
              id="companyName"
              name="companyName"
              type="text"
              value={form.companyName}
              onChange={(e) => updateField('companyName', e.target.value)}
              placeholder="Aura Jewels Pvt Ltd"
              className="mt-1 w-full h-9 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-navy"
            />
            {fieldErrors.companyName && (
              <p className="mt-1 text-[12px] text-red-700">{fieldErrors.companyName}</p>
            )}
          </div>

          <div>
            <label htmlFor="enquirySubject" className="block text-[13px] font-medium text-erp-navy">
              Enquiry Topic
            </label>
            <input
              id="enquirySubject"
              name="enquirySubject"
              type="text"
              value={form.enquirySubject}
              onChange={(e) => updateField('enquirySubject', e.target.value)}
              placeholder="ERP implementation & pricing"
              className="mt-1 w-full h-9 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-navy"
            />
            {fieldErrors.enquirySubject && (
              <p className="mt-1 text-[12px] text-red-700">{fieldErrors.enquirySubject}</p>
            )}
          </div>
        </div>

        <div>
          <label htmlFor="enquiryMessage" className="block text-[13px] font-medium text-erp-navy">
            Message
          </label>
          <textarea
            id="enquiryMessage"
            name="enquiryMessage"
            rows={4}
            value={form.enquiryMessage}
            onChange={(e) => updateField('enquiryMessage', e.target.value)}
            placeholder="Tell us about your vault locations, karigar workflows, or timeline..."
            className="mt-1 w-full py-2 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-navy"
          />
          {fieldErrors.enquiryMessage && (
            <p className="mt-1 text-[12px] text-red-700">{fieldErrors.enquiryMessage}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <p className="text-[12px] text-erp-slate">
            {selectedCompanyId
              ? 'Demo company selected — enquiry will link directly to that account.'
              : 'No demo company selected — corporate email domains match registered accounts automatically.'}
          </p>
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center justify-center h-9 px-5 rounded-card bg-erp-accent text-white text-[13px] font-medium hover:bg-erp-accentHover transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {isSubmitting ? 'Submitting...' : 'Submit Enquiry'}
          </button>
        </div>
      </form>
    </div>
  );
}
