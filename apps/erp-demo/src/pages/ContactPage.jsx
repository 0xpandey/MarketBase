/**
 * NexusERP Contact Sales page (structural layout only; enquiry submission deferred to later part).
 */
export function ContactPage() {
  return (
    <div className="max-w-3xl mx-auto py-14 px-4 sm:px-6">
      <h1 className="text-[28px] font-semibold tracking-[-0.015em] text-erp-navy">
        Request a Demo &amp; Sales Consultation
      </h1>
      <p className="mt-2 text-[15px] text-erp-slate">
        Speak with a NexusERP solutions architect about your manufacturing and inventory workflows.
      </p>

      <div className="mt-8 bg-erp-section border border-erp-border rounded-card p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="contactName" className="block text-[13px] font-medium text-erp-navy">
              Full Name
            </label>
            <input
              id="contactName"
              type="text"
              disabled
              placeholder="Available in activity ingestion phase"
              className="mt-1 w-full h-9 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-slate"
            />
          </div>
          <div>
            <label htmlFor="contactEmail" className="block text-[13px] font-medium text-erp-navy">
              Work Email
            </label>
            <input
              id="contactEmail"
              type="email"
              disabled
              placeholder="name@company.com"
              className="mt-1 w-full h-9 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-slate"
            />
          </div>
        </div>

        <div>
          <label htmlFor="enquirySubject" className="block text-[13px] font-medium text-erp-navy">
            Enquiry Topic
          </label>
          <input
            id="enquirySubject"
            type="text"
            disabled
            placeholder="ERP implementation & pricing"
            className="mt-1 w-full h-9 px-3 rounded-control border border-erp-border bg-erp-canvas text-[14px] text-erp-slate"
          />
        </div>

        <p className="text-[12px] text-erp-slate">
          Interactive enquiry submission will be enabled in the ERP Activity Ingestion milestone.
        </p>
      </div>
    </div>
  );
}
