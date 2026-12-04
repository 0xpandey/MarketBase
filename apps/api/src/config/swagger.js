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
  },
  components: {
    schemas: {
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
