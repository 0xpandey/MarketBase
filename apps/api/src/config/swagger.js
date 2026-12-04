/**
 * OpenAPI 3.0 specification for MarketPulse API v1.
 */
export const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'MarketPulse API',
    version: '0.1.0',
    description:
      'REST API for MarketPulse — AI-Powered B2B Sales & Marketing Intelligence Platform.',
  },
  servers: [
    {
      url: '/api/v1',
      description: 'API v1 base path',
    },
  ],
  tags: [
    {
      name: 'System',
      description: 'Health and operational status endpoints',
    },
    {
      name: 'Companies',
      description: 'B2B target account management, ownership, and soft archival',
    },
    {
      name: 'Contacts',
      description: 'Account-linked stakeholder management and primary contact assignment',
    },
    {
      name: 'Leads',
      description: 'Canonical 7-stage B2B sales lead pipeline endpoints',
    },
    {
      name: 'Activities',
      description: 'Public ERP demo activity ingestion and company activity timeline endpoints',
    },
    {
      name: 'Intent',
      description: 'Deterministic buying intent scoring and recalculation endpoints',
    },
  ],
  paths: {
    '/health': {
      get: {
        tags: ['System'],
        summary: 'Check API and database health',
        operationId: 'getHealth',
        responses: {
          200: {
            description: 'Service and MongoDB connection are healthy',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    success: { type: 'boolean', example: true },
                    data: {
                      type: 'object',
                      properties: {
                        status: { type: 'string', example: 'ok' },
                        db: { type: 'string', example: 'connected' },
                        uptime: { type: 'number', example: 12.34 },
                        timestamp: { type: 'string', format: 'date-time' },
                      },
                    },
                  },
                },
              },
            },
          },
          503: {
            description: 'Database connection is unavailable',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/ErrorResponse',
                },
              },
            },
          },
        },
      },
    },
    '/leads': {
      get: {
        tags: ['Leads'],
        summary: 'List leads with RBAC scoping, filters, search, sorting, and pagination',
        operationId: 'listLeads',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'source', in: 'query', schema: { type: 'string' } },
          { name: 'assignedTo', in: 'query', schema: { type: 'string' } },
          { name: 'company', in: 'query', schema: { type: 'string' } },
          { name: 'campaign', in: 'query', schema: { type: 'string' } },
          { name: 'unverifiedOnly', in: 'query', schema: { type: 'boolean' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'Paginated leads list and pipeline stage counts' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Authentication required' },
        },
      },
      post: {
        tags: ['Leads'],
        summary: 'Create a new CRM lead (initializes status to new)',
        operationId: 'createLead',
        responses: {
          201: { description: 'Lead created' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Referenced company, contact, or campaign not found' },
        },
      },
    },
    '/leads/{id}': {
      get: {
        tags: ['Leads'],
        summary: 'Get a single lead by ID',
        operationId: 'getLeadById',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Lead retrieved' },
          400: { description: 'Invalid ObjectId' },
          404: { description: 'Lead not found' },
        },
      },
      patch: {
        tags: ['Leads'],
        summary: 'Update permitted lead fields (and reassign if authorized)',
        operationId: 'updateLead',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Lead updated' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Lead not found' },
        },
      },
      delete: {
        tags: ['Leads'],
        summary: 'Archive a lead (Admin and Sales Manager only)',
        operationId: 'archiveLead',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Lead archived' },
          403: { description: 'Forbidden' },
          404: { description: 'Lead not found' },
        },
      },
    },
    '/leads/{id}/status': {
      patch: {
        tags: ['Leads'],
        summary: 'Transition a lead through canonical 7-stage pipeline',
        operationId: 'transitionLeadStatus',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Lead stage transitioned' },
          400: { description: 'Validation error (e.g., missing lostReason)' },
          403: { description: 'Forbidden' },
          404: { description: 'Lead not found' },
          422: { description: 'Invalid stage transition' },
        },
      },
    },
    '/leads/{id}/link-company': {
      patch: {
        tags: ['Leads'],
        summary: 'Link and verify an existing Company (and optional Contact) onto a Lead',
        operationId: 'linkLeadCompany',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['company'],
                properties: {
                  company: { type: 'string', description: '24-char Company ObjectId' },
                  contact: { type: 'string', nullable: true, description: 'Optional 24-char Contact ObjectId' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Company linked and verified on Lead' },
          400: { description: 'Validation error or Contact mismatch' },
          403: { description: 'Forbidden' },
          404: { description: 'Lead, Company, or Contact not found' },
          422: { description: 'Lead is archived' },
        },
      },
    },
    '/companies': {
      get: {
        tags: ['Companies'],
        summary: 'List companies with RBAC scoping, filters, search, sorting, and pagination',
        operationId: 'listCompanies',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'industry', in: 'query', schema: { type: 'string' } },
          { name: 'country', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['prospect', 'customer', 'inactive'] } },
          { name: 'companySize', in: 'query', schema: { type: 'string', enum: ['small', 'medium', 'large', 'enterprise'] } },
          { name: 'minIntent', in: 'query', schema: { type: 'number', minimum: 0, maximum: 100 } },
          { name: 'includeArchived', in: 'query', schema: { type: 'boolean' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'Paginated companies list' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Authentication required' },
        },
      },
      post: {
        tags: ['Companies'],
        summary: 'Create a new company',
        operationId: 'createCompany',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CompanyInput' },
            },
          },
        },
        responses: {
          201: { description: 'Company created' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          409: { description: 'Duplicate domain' },
        },
      },
    },
    '/companies/{id}': {
      get: {
        tags: ['Companies'],
        summary: 'Get a single company by ID',
        operationId: 'getCompanyById',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Company retrieved' },
          400: { description: 'Invalid ObjectId' },
          404: { description: 'Company not found' },
        },
      },
      patch: {
        tags: ['Companies'],
        summary: 'Update permitted company fields (and reassign owner if authorized)',
        operationId: 'updateCompany',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Company updated' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Company not found' },
          409: { description: 'Duplicate domain' },
          422: { description: 'Company is archived' },
        },
      },
      delete: {
        tags: ['Companies'],
        summary: 'Soft-archive a company (Admin and Sales Manager only)',
        operationId: 'archiveCompany',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Company archived' },
          403: { description: 'Forbidden' },
          404: { description: 'Company not found' },
        },
      },
    },
    '/contacts': {
      get: {
        tags: ['Contacts'],
        summary: 'List contacts with RBAC scoping, company filter, search, sorting, and pagination',
        operationId: 'listContacts',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'company', in: 'query', schema: { type: 'string' } },
          { name: 'includeArchived', in: 'query', schema: { type: 'boolean' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'Paginated contacts list' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Authentication required' },
        },
      },
      post: {
        tags: ['Contacts'],
        summary: 'Create a new contact linked to an active company',
        operationId: 'createContact',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ContactInput' },
            },
          },
        },
        responses: {
          201: { description: 'Contact created' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Company not found' },
          409: { description: 'Duplicate email within company' },
          422: { description: 'Company is archived' },
        },
      },
    },
    '/contacts/{id}': {
      patch: {
        tags: ['Contacts'],
        summary: 'Update permitted contact fields',
        operationId: 'updateContact',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Contact updated' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Contact not found' },
          409: { description: 'Duplicate email within company' },
          422: { description: 'Contact is archived' },
        },
      },
      delete: {
        tags: ['Contacts'],
        summary: 'Soft-archive a contact',
        operationId: 'archiveContact',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Contact archived' },
          403: { description: 'Forbidden' },
          404: { description: 'Contact not found' },
        },
      },
    },
    '/contacts/{id}/primary': {
      patch: {
        tags: ['Contacts'],
        summary: 'Atomically set a contact as the sole primary contact for its company',
        operationId: 'setPrimaryContact',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Contact set as primary' },
          403: { description: 'Forbidden' },
          404: { description: 'Contact not found' },
          422: { description: 'Contact or company is archived' },
        },
      },
    },
    '/activities/demo-companies': {
      get: {
        tags: ['Activities'],
        summary: 'List predefined active demo companies for the ERP Demo Company Switcher',
        operationId: 'listDemoCompanies',
        responses: {
          200: { description: 'List of active demo companies ({ id, name })' },
          403: { description: 'Origin not allowed' },
        },
      },
    },
    '/activities/ingest': {
      post: {
        tags: ['Activities'],
        summary: 'Ingest an ERP demo visitor activity event with idempotency and intent scoring',
        operationId: 'ingestActivity',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/ActivityIngestInput' },
            },
          },
        },
        responses: {
          201: { description: 'Activity recorded and intent score recalculated' },
          200: { description: 'Idempotent replay of previously ingested event' },
          400: { description: 'Strict schema, metadata, or demo company validation error' },
          403: { description: 'Origin not allowed' },
          404: { description: 'Demo company not found' },
          413: { description: 'Payload exceeds 16 KB limit' },
          429: { description: 'Rate limit exceeded (60 req/min)' },
        },
      },
    },
    '/companies/{id}/activities': {
      get: {
        tags: ['Activities'],
        summary: 'List paginated activity timeline for a company (RBAC and ownership scoped)',
        operationId: 'listCompanyActivities',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'eventType', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'Paginated company activities' },
          400: { description: 'Invalid ObjectId or query parameters' },
          403: { description: 'Forbidden' },
          404: { description: 'Company not found' },
        },
      },
    },
    '/companies/{id}/intent/recalculate': {
      post: {
        tags: ['Intent'],
        summary: 'Deterministically recalculate company intentScore and intentLevel from Activities',
        operationId: 'recalculateCompanyIntent',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Recalculated intentScore and intentLevel' },
          400: { description: 'Invalid ObjectId' },
          403: { description: 'Forbidden (Admin and Sales Manager only)' },
          404: { description: 'Company not found' },
        },
      },
    },
  },
  components: {
    schemas: {
      CompanyInput: {
        type: 'object',
        required: ['name', 'industry', 'country', 'companySize'],
        properties: {
          name: { type: 'string', maxLength: 150 },
          industry: { type: 'string', maxLength: 100 },
          country: { type: 'string', maxLength: 100 },
          companySize: { type: 'string', enum: ['small', 'medium', 'large', 'enterprise'] },
          status: { type: 'string', enum: ['prospect', 'customer', 'inactive'] },
          owner: { type: 'string' },
          website: { type: 'string', format: 'uri' },
          domain: { type: 'string' },
          location: { type: 'string', maxLength: 150 },
          city: { type: 'string', maxLength: 100 },
          employeeCount: { type: 'integer', minimum: 1 },
          annualRevenue: { type: 'number', minimum: 0 },
        },
      },
      ContactInput: {
        type: 'object',
        required: ['company', 'firstName', 'lastName', 'email'],
        properties: {
          company: { type: 'string' },
          firstName: { type: 'string', maxLength: 100 },
          lastName: { type: 'string', maxLength: 100 },
          email: { type: 'string', format: 'email' },
          phone: { type: 'string', maxLength: 40 },
          jobTitle: { type: 'string', maxLength: 120 },
          department: { type: 'string', maxLength: 100 },
          isPrimary: { type: 'boolean' },
          owner: { type: 'string' },
        },
      },
      ActivityIngestInput: {
        type: 'object',
        required: ['visitorId', 'sessionId', 'eventType', 'idempotencyKey'],
        properties: {
          visitorId: { type: 'string', format: 'uuid' },
          sessionId: { type: 'string', format: 'uuid' },
          eventType: {
            type: 'string',
            enum: [
              'homepage_visit',
              'product_visit',
              'pricing_visit',
              'brochure_download',
              'contact_submission',
            ],
          },
          idempotencyKey: { type: 'string', maxLength: 256 },
          demoCompanyId: { type: 'string', nullable: true },
          pageUrl: { type: 'string', maxLength: 500 },
          metadata: { type: 'object' },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'SERVICE_UNAVAILABLE' },
              message: { type: 'string', example: 'Database connection is unavailable.' },
              requestId: { type: 'string', example: 'req_12345678-1234-1234-1234-1234567890ab' },
              details: {
                type: 'array',
                items: { type: 'object' },
              },
            },
          },
        },
      },
    },
  },
};
