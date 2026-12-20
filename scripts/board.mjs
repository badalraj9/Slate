// Keep MCP protocol validation while avoiding a second Node process for local calls.
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { register } from 'tsx/esm/api';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));
register();
const { server } = await import('../src/server/tools.ts');
const client = new Client({name:'board-local',version:'1'});
const [local, remote] = InMemoryTransport.createLinkedPair();
async function run(name, args = {}) {
  const reply = await client.callTool({name, arguments:args});
  if (reply.isError && !interactive) process.exitCode = 1;
  for (const part of reply.content)
    console.log(part.type === 'text' ? part.text : 'Use the MCP client for image content.');
}
const [name = 'find_ideas', raw = '{}'] = process.argv.slice(2);
const interactive = name === '--session';
try {
  await server.connect(remote);
  await client.connect(local);
  if (interactive) {
    const lines = createInterface({input:process.stdin,terminal:false});
    console.log('ready');
    for await (const line of lines) {
      if (line === 'quit') break;
      try {
        const [tool, args] = JSON.parse(line);
        await run(tool,args);
      } catch (error) { console.log(JSON.stringify({error:error.message})); }
    }
    lines.close();
  } else {
    await run(name, JSON.parse(raw === '-' ? readFileSync(0,'utf8').replace(/^\uFEFF/,'') : raw));
  }
} finally {
  await client.close();
  await server.close();
}
