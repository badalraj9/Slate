import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { server } from './tools';

await server.connect(new StdioServerTransport());
