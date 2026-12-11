import { once } from 'node:events';
import { server } from '../src/server.ts';
if (!server.listening) await once(server, 'listening');
process.send(server.address().port);
