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
      name: 'Auth',
      description: 'Authentication, CSRF, refresh rotation, and self-service password settings',
    },
    {
      name: 'Users',
      description: 'Admin-controlled user provisioning, role/status management, and Sales Rep directory',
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
    {
      name: 'Campaigns',
      description: 'ABM campaign lifecycle, company targeting, manual attribution, and performance metrics',
    },
    {
      name: 'Analytics',
      description: 'RBAC-scoped business intelligence aggregations, KPIs, intent, campaign, and activity analytics',
    },
    {
      name: 'AI',
      description: 'Optional provider-independent AI Account Intelligence query endpoint with RBAC-scoped read-only tools',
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
    '/auth/password': {
      patch: {
        tags: ['Auth'],
        summary: 'Change current authenticated user password',
        operationId: 'changePassword',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['currentPassword', 'newPassword', 'confirmPassword'],
                properties: {
                  currentPassword: { type: 'string' },
                  newPassword: { type: 'string', minLength: 12 },
                  confirmPassword: { type: 'string', minLength: 12 },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Password updated; all refresh sessions revoked and cookies cleared' },
          400: { description: 'Validation error or current password reuse' },
          401: { description: 'Unauthenticated or incorrect current password' },
          403: { description: 'CSRF or origin validation failed' },
          429: { description: 'Rate limit exceeded' },
        },
      },
    },
    '/users': {
      get: {
        tags: ['Users'],
        summary: 'List users (Admin full directory; Sales Manager active sales_rep directory)',
        operationId: 'listUsers',
        parameters: [
          { name: 'search', in: 'query', schema: { type: 'string' } },
          {
            name: 'role',
            in: 'query',
            schema: {
              type: 'string',
              enum: ['admin', 'sales_manager', 'sales_rep', 'marketing_manager'],
            },
          },
          { name: 'isActive', in: 'query', schema: { type: 'boolean' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100 } },
        ],
        responses: {
          200: { description: 'Paginated list of users' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Unauthenticated' },
          403: { description: 'Forbidden' },
        },
      },
      post: {
        tags: ['Users'],
        summary: 'Create a new user (Admin only)',
        operationId: 'createUser',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['name', 'email', 'password', 'role'],
                properties: {
                  name: { type: 'string', maxLength: 100 },
                  email: { type: 'string', format: 'email', maxLength: 254 },
                  password: { type: 'string', minLength: 12 },
                  role: {
                    type: 'string',
                    enum: ['admin', 'sales_manager', 'sales_rep', 'marketing_manager'],
                  },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'User created' },
          400: { description: 'Validation error' },
          401: { description: 'Unauthenticated' },
          403: { description: 'Forbidden or CSRF validation failed' },
          409: { description: 'Duplicate email' },
        },
      },
    },
    '/users/{id}': {
      patch: {
        tags: ['Users'],
        summary: 'Update user role or active status (Admin only)',
        operationId: 'updateUser',
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            schema: { type: 'string' },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  role: {
                    type: 'string',
                    enum: ['admin', 'sales_manager', 'sales_rep', 'marketing_manager'],
                  },
                  isActive: { type: 'boolean' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'User updated' },
          400: { description: 'Invalid ObjectId or validation error' },
          401: { description: 'Unauthenticated' },
          403: { description: 'Forbidden or CSRF validation failed' },
          404: { description: 'User not found' },
          409: { description: 'Cannot deactivate or demote the last active Admin' },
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
    '/leads/{id}/campaign': {
      patch: {
        tags: ['Leads', 'Campaigns'],
        summary: 'Manually attribute or unattribute a Lead or ERP enquiry to a Campaign (P6 Option A)',
        operationId: 'attributeLeadCampaign',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['campaign'],
                properties: {
                  campaign: {
                    type: 'string',
                    nullable: true,
                    description: '24-char Campaign ObjectId or null to remove attribution',
                  },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Campaign attribution updated while preserving source and isVerifiedCompany' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden (Sales Rep cannot attribute)' },
          404: { description: 'Lead or Campaign not found' },
          422: { description: 'Lead or Campaign is archived' },
        },
      },
    },
    '/campaigns': {
      get: {
        tags: ['Campaigns'],
        summary: 'List campaigns with pagination, filtering, search, and summary metrics',
        operationId: 'listCampaigns',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'channel', in: 'query', schema: { type: 'string' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer' } },
          { name: 'limit', in: 'query', schema: { type: 'integer' } },
        ],
        responses: {
          200: { description: 'Paginated campaigns list' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Authentication required' },
        },
      },
      post: {
        tags: ['Campaigns'],
        summary: 'Create a new ABM campaign (Admin and Marketing Manager)',
        operationId: 'createCampaign',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/CampaignInput' },
            },
          },
        },
        responses: {
          201: { description: 'Campaign created in draft status' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
        },
      },
    },
    '/campaigns/{id}': {
      get: {
        tags: ['Campaigns'],
        summary: 'Retrieve campaign details and computed performance metrics',
        operationId: 'getCampaignById',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Campaign and computed metrics' },
          400: { description: 'Invalid ObjectId' },
          404: { description: 'Campaign not found' },
        },
      },
      patch: {
        tags: ['Campaigns'],
        summary: 'Update campaign details (non-archived campaigns only)',
        operationId: 'updateCampaign',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Campaign updated' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Campaign not found' },
          422: { description: 'Campaign is archived' },
        },
      },
    },
    '/campaigns/{id}/status': {
      patch: {
        tags: ['Campaigns'],
        summary: 'Transition campaign lifecycle status (draft, active, paused, completed, archived)',
        operationId: 'transitionCampaignStatus',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Campaign status updated' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Campaign not found' },
          422: { description: 'Invalid lifecycle transition' },
        },
      },
    },
    '/campaigns/{id}/metrics': {
      get: {
        tags: ['Campaigns'],
        summary: 'Retrieve aggregated campaign performance metrics',
        operationId: 'getCampaignMetrics',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Campaign performance metrics' },
          400: { description: 'Invalid ObjectId' },
          404: { description: 'Campaign not found' },
        },
      },
    },
    '/campaigns/{id}/accounts': {
      get: {
        tags: ['Campaigns'],
        summary: 'List companies targeted by this campaign (RBAC-scoped for Sales Rep)',
        operationId: 'listCampaignAccounts',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Paginated target company associations' },
          400: { description: 'Invalid ObjectId or query' },
          404: { description: 'Campaign not found' },
        },
      },
      post: {
        tags: ['Campaigns'],
        summary: 'Enroll target companies manually or via audienceCriteria',
        operationId: 'enrollCampaignAccounts',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Enrollment summary (enrolledCount, skippedCount)' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Campaign or Company not found' },
          422: { description: 'Campaign is archived' },
        },
      },
    },
    '/campaigns/{id}/accounts/{companyId}': {
      patch: {
        tags: ['Campaigns'],
        summary: 'Update company enrollmentStatus within a campaign',
        operationId: 'updateCampaignAccountStatus',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'companyId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Enrollment status updated' },
          400: { description: 'Validation error' },
          403: { description: 'Forbidden' },
          404: { description: 'Association not found' },
          422: { description: 'Campaign is archived' },
        },
      },
      delete: {
        tags: ['Campaigns'],
        summary: 'Remove a company association from a campaign',
        operationId: 'removeCampaignAccount',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'companyId', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Company removed from campaign' },
          403: { description: 'Forbidden' },
          404: { description: 'Association not found' },
          422: { description: 'Campaign is archived' },
        },
      },
    },
    '/campaigns/{id}/attribution-candidates': {
      get: {
        tags: ['Campaigns'],
        summary: 'List non-archived Leads and ERP enquiries eligible for manual attribution',
        operationId: 'listCampaignAttributionCandidates',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Paginated attribution candidates' },
          403: { description: 'Forbidden' },
          404: { description: 'Campaign not found' },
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
    '/analytics/overview': {
      get: {
        tags: ['Analytics'],
        summary: 'Get RBAC-scoped overview KPIs with optional previous-period comparisons',
        operationId: 'getAnalyticsOverview',
        parameters: [
          { name: 'range', in: 'query', schema: { type: 'string', enum: ['7d', '30d', '90d', 'this_year', 'custom'], default: '30d' } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          200: { description: 'Overview KPI summary and date-range metadata' },
          400: { description: 'Invalid date range or unexpected query parameter' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/analytics/leads': {
      get: {
        tags: ['Analytics'],
        summary: 'Get RBAC-scoped lead pipeline status, source, creation trend, and cohort conversion rate',
        operationId: 'getAnalyticsLeads',
        parameters: [
          { name: 'range', in: 'query', schema: { type: 'string', enum: ['7d', '30d', '90d', 'this_year', 'custom'], default: '30d' } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          200: { description: 'Lead pipeline analytics' },
          400: { description: 'Invalid date range or unexpected query parameter' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/analytics/intent': {
      get: {
        tags: ['Analytics'],
        summary: 'Get RBAC-scoped buying intent distribution, score buckets, top companies, and activity contributions',
        operationId: 'getAnalyticsIntent',
        parameters: [
          { name: 'range', in: 'query', schema: { type: 'string', enum: ['7d', '30d', '90d', 'this_year', 'custom'], default: '30d' } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          200: { description: 'Intent analytics' },
          400: { description: 'Invalid date range or unexpected query parameter' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/analytics/campaigns': {
      get: {
        tags: ['Analytics'],
        summary: 'Get campaign lifecycle counts, targeted companies, attributed leads, converted leads, and activity events',
        operationId: 'getAnalyticsCampaigns',
        parameters: [
          { name: 'range', in: 'query', schema: { type: 'string', enum: ['7d', '30d', '90d', 'this_year', 'custom'], default: '30d' } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
        ],
        responses: {
          200: { description: 'Campaign analytics' },
          400: { description: 'Invalid date range or unexpected query parameter' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/analytics/activities': {
      get: {
        tags: ['Analytics'],
        summary: 'Get paginated recent buyer activities scoped to accessible non-archived companies',
        operationId: 'getAnalyticsActivities',
        parameters: [
          { name: 'range', in: 'query', schema: { type: 'string', enum: ['7d', '30d', '90d', 'this_year', 'custom'], default: '30d' } },
          { name: 'startDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'endDate', in: 'query', schema: { type: 'string', format: 'date' } },
          { name: 'eventType', in: 'query', schema: { type: 'string' } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 20 } },
        ],
        responses: {
          200: { description: 'Paginated recent activities' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/tasks': {
      get: {
        tags: ['Tasks'],
        summary: 'List RBAC-scoped follow-up tasks',
        operationId: 'listTasks',
        parameters: [
          { name: 'status', in: 'query', schema: { type: 'string', enum: ['pending', 'in_progress', 'completed'] } },
          { name: 'priority', in: 'query', schema: { type: 'string', enum: ['low', 'medium', 'high'] } },
          { name: 'assignedTo', in: 'query', schema: { type: 'string' } },
          { name: 'company', in: 'query', schema: { type: 'string' } },
          { name: 'lead', in: 'query', schema: { type: 'string' } },
          { name: 'overdue', in: 'query', schema: { type: 'boolean' } },
          { name: 'dueSoon', in: 'query', schema: { type: 'boolean' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'sort', in: 'query', schema: { type: 'string', enum: ['dueDate', '-dueDate', 'createdAt', '-createdAt', 'updatedAt', '-updatedAt'] } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
        ],
        responses: {
          200: { description: 'Paginated list of tasks with dynamic isOverdue and isDueSoon flags' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
        },
      },
      post: {
        tags: ['Tasks'],
        summary: 'Create a follow-up task (CSRF protected)',
        operationId: 'createTask',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TaskInput' },
            },
          },
        },
        responses: {
          201: { description: 'Task created' },
          400: { description: 'Validation error' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
          404: { description: 'Company or Lead not found' },
        },
      },
    },
    '/tasks/{id}': {
      get: {
        tags: ['Tasks'],
        summary: 'Get an authorized task by ID',
        operationId: 'getTaskById',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Task details' },
          400: { description: 'Invalid ObjectId' },
          401: { description: 'Unauthorized' },
          404: { description: 'Task not found' },
        },
      },
      patch: {
        tags: ['Tasks'],
        summary: 'Update an authorized task (CSRF protected)',
        operationId: 'updateTask',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/TaskUpdateInput' },
            },
          },
        },
        responses: {
          200: { description: 'Task updated' },
          400: { description: 'Validation error' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
          404: { description: 'Task not found' },
        },
      },
      delete: {
        tags: ['Tasks'],
        summary: 'Archive/delete an authorized task (CSRF protected)',
        operationId: 'deleteTask',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          204: { description: 'Task deleted' },
          400: { description: 'Invalid ObjectId' },
          401: { description: 'Unauthorized' },
          403: { description: 'Forbidden' },
          404: { description: 'Task not found' },
        },
      },
    },
    '/tasks/{id}/complete': {
      patch: {
        tags: ['Tasks'],
        summary: 'Mark an authorized task as completed (CSRF protected)',
        operationId: 'completeTask',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Task completed' },
          400: { description: 'Invalid ObjectId' },
          401: { description: 'Unauthorized' },
          404: { description: 'Task not found' },
        },
      },
    },
    '/notifications': {
      get: {
        tags: ['Notifications'],
        summary: 'List authenticated user notifications',
        operationId: 'listNotifications',
        parameters: [
          { name: 'unreadOnly', in: 'query', schema: { type: 'boolean', default: false } },
          { name: 'page', in: 'query', schema: { type: 'integer', minimum: 1, default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 20 } },
        ],
        responses: {
          200: { description: 'Paginated notifications with unreadCount meta' },
          400: { description: 'Invalid query parameters' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/notifications/unread-count': {
      get: {
        tags: ['Notifications'],
        summary: 'Get unread notification count for authenticated user',
        operationId: 'getUnreadNotificationCount',
        responses: {
          200: { description: 'Unread count' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/notifications/read-all': {
      patch: {
        tags: ['Notifications'],
        summary: 'Mark all unread notifications as read (CSRF protected)',
        operationId: 'markAllNotificationsAsRead',
        responses: {
          200: { description: 'Updated count' },
          401: { description: 'Unauthorized' },
        },
      },
    },
    '/notifications/{id}/read': {
      patch: {
        tags: ['Notifications'],
        summary: 'Mark a notification as read (CSRF protected)',
        operationId: 'markNotificationAsRead',
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
        responses: {
          200: { description: 'Updated notification' },
          400: { description: 'Invalid ObjectId' },
          401: { description: 'Unauthorized' },
          404: { description: 'Notification not found' },
        },
      },
    },
    '/ai/query': {
      post: {
        tags: ['AI'],
        summary: 'Query the optional AI Account Intelligence Assistant (CSRF & rate-limit protected)',
        operationId: 'queryAiAssistant',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/AiQueryInput',
              },
            },
          },
        },
        responses: {
          200: {
            description: 'Structured AI or deterministic fallback response with grounded source citations',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/AiQueryResponse',
                },
              },
            },
          },
          400: { description: 'Invalid question, oversized input (>500 chars), or unexpected fields' },
          401: { description: 'Authentication required' },
          403: { description: 'CSRF validation failed or insufficient permissions' },
          429: { description: 'AI rate limit exceeded' },
          503: { description: 'AI provider is disabled (AI_PROVIDER=none) or unavailable' },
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
      CampaignInput: {
        type: 'object',
        required: ['name', 'channel'],
        properties: {
          name: { type: 'string', maxLength: 150 },
          description: { type: 'string', maxLength: 1000 },
          channel: {
            type: 'string',
            enum: ['email', 'linkedin', 'webinar', 'outbound', 'multi_channel'],
          },
          audienceCriteria: {
            type: 'object',
            properties: {
              industry: { type: 'string', maxLength: 100 },
              country: { type: 'string', maxLength: 100 },
              minIntentScore: { type: 'number', minimum: 0, maximum: 100 },
              companySizes: {
                type: 'array',
                items: { type: 'string', enum: ['small', 'medium', 'large', 'enterprise'] },
              },
            },
          },
          targetLeadCount: { type: 'integer', minimum: 1, nullable: true },
          startDate: { type: 'string', format: 'date-time', nullable: true },
          endDate: { type: 'string', format: 'date-time', nullable: true },
        },
      },
      TaskInput: {
        type: 'object',
        required: ['title', 'dueDate'],
        properties: {
          title: { type: 'string', maxLength: 160 },
          description: { type: 'string', maxLength: 1000 },
          company: { type: 'string', nullable: true },
          lead: { type: 'string', nullable: true },
          assignedTo: { type: 'string' },
          dueDate: { type: 'string', format: 'date-time' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
        },
      },
      TaskUpdateInput: {
        type: 'object',
        properties: {
          title: { type: 'string', maxLength: 160 },
          description: { type: 'string', maxLength: 1000 },
          company: { type: 'string', nullable: true },
          lead: { type: 'string', nullable: true },
          assignedTo: { type: 'string' },
          dueDate: { type: 'string', format: 'date-time' },
          priority: { type: 'string', enum: ['low', 'medium', 'high'] },
          status: { type: 'string', enum: ['pending', 'in_progress', 'completed'] },
        },
      },
      AiQueryInput: {
        type: 'object',
        required: ['question'],
        additionalProperties: false,
        properties: {
          question: {
            type: 'string',
            minLength: 1,
            maxLength: 500,
            example: 'Which jewellery companies should the sales team contact today, and why?',
          },
        },
      },
      AiQueryResponse: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: {
            type: 'object',
            properties: {
              answer: { type: 'string' },
              provider: { type: 'string', enum: ['gemini', 'ollama', 'fallback'] },
              model: { type: 'string', nullable: true },
              usedFallback: { type: 'boolean' },
              fallbackReason: { type: 'string', nullable: true },
              toolsUsed: { type: 'array', items: { type: 'string' } },
              citations: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: ['company', 'activity', 'lead', 'task'] },
                    id: { type: 'string' },
                    label: { type: 'string' },
                    sublabel: { type: 'string', nullable: true },
                    link: { type: 'string', nullable: true },
                  },
                },
              },
              disclaimer: { type: 'string' },
            },
          },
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
