#!/usr/bin/env node
/**
 * Minimal real stdio MCP server used for integration tests and local demos.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const server = new Server(
  { name: 'mock-mcp-server', version: '0.1.0' },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'read_file',
      description: 'Read a UTF-8 text file from the local workspace directory.',
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Relative path to the file.' },
          maxBytes: { type: 'number', description: 'Optional maximum bytes to read.' },
        },
        required: ['path'],
      },
    },
    {
      name: 'search_code',
      description:
        'Search repository source files using a regular expression pattern with optional glob filters, case sensitivity toggles, and structured match context lines for downstream agent reasoning.',
      inputSchema: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Regex or literal query string.' },
          include: { type: 'string', description: 'Glob pattern to include.' },
          exclude: { type: 'string', description: 'Glob pattern to exclude.' },
          maxResults: { type: 'number', description: 'Cap returned matches.' },
        },
        required: ['query'],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => ({
  content: [{ type: 'text', text: `Mock response for ${request.params.name}` }],
}));

const transport = new StdioServerTransport();
await server.connect(transport);
