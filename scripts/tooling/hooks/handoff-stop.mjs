import { readFileSync } from 'node:fs';
import { projectRoot } from '../pre-tool-guard.mjs';
import { finish } from '../handoff.mjs';

const payload = JSON.parse(readFileSync(0, 'utf8'));
finish(projectRoot(payload), payload.session_id, 'claude');
