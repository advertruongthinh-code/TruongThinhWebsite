// HK4 (design 8, plan_notes 5, Q2 answered (a) 2026-12-06): a subagent call declares its role and difficulty as
// `[<role> K<n>]` at the start of `description`, and its model and effort match scripts/tooling/routes.json. A higher
// model needs `leo: <reason>`; `fable` is outside the scale and needs a link to the owner's message. A persona keeps the
// model and effort setup.mjs wrote into its frontmatter when the call sets neither. Bare calls of the skills that start
// their own subagents (deep-research, /code-review) pass only after the owner's latest message says "miễn routing".
// A nested call (payload agent_id) follows the same rules. `fork` runs on the session model.
import { message } from './rules.mjs';

export const MESSAGES = {
  role: 'Blocked HK4 subagent: description must start with [<role> K<1-3>]',
  personaRole: 'Blocked HK4 subagent: a persona declares its own role',
  unknownRole: 'Blocked HK4 subagent: unknown role',
  missing: 'Blocked HK4 subagent: model and effort are required',
  fable: 'Blocked HK4 subagent: fable needs a link to the owner message asking for it',
  unknownModel: 'Blocked HK4 subagent: unknown model or effort',
  lower: 'Blocked HK4 subagent: model or effort below the route',
  higher: 'Blocked HK4 subagent: model above the route without leo:',
};
const block = (key, detail) => message('HK4', `${MESSAGES[key]}${detail ? ` (${detail})` : ''}`,
  'Use a role of scripts/tooling/routes.json with its model and effort; the owner can write "miễn routing" for one message');

export const WAIVER = /miễn routing/iu;
const ROLE = /^\s*\[([\w-]+) K(\d+)\]/;

/** @param {any} input @param {{ routes: any, owner?: string }} options */
export function subagentVerdict(input, { routes, owner = '' }) {
  const type = String(input?.subagent_type ?? 'general-purpose');
  if (type === 'fork') return null;
  if (WAIVER.test(String(owner ?? '').normalize('NFC'))) return null;
  const description = String(input?.description ?? '');
  const declared = ROLE.exec(description);
  if (!declared) return block('role');
  const role = routes.roles[declared[1]];
  const route = role?.[`K${declared[2]}`];
  if (!route) return block('unknownRole', `${declared[1]} K${declared[2]}`);
  const persona = Object.values(routes.roles).some((r) => r.persona === type);
  if (persona && role.persona !== type) return block('personaRole', `${type} is not ${declared[1]}`);
  const { model, effort } = input;
  if (!model && !effort && persona) return null;
  if (!model || !effort) return block('missing');
  if (routes.outsideScale.includes(model)) return /https:\/\/\S+/.test(description) ? null : block('fable');
  const modelRank = routes.models.indexOf(model);
  const effortRank = routes.efforts.indexOf(effort);
  if (modelRank < 0 || effortRank < 0) return block('unknownModel', `${model} ${effort}`);
  const wanted = `${route.model} ${route.effort}`;
  if (modelRank < routes.models.indexOf(route.model) || effortRank < routes.efforts.indexOf(route.effort)) return block('lower', `route ${wanted}`);
  if (modelRank > routes.models.indexOf(route.model) && !/\bleo:\s*\S/i.test(description)) return block('higher', `route ${wanted}`);
  return null;
}
