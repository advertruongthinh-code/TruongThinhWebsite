// Home page project strip (page-home R8): content/home-projects.json lists project ids; the build renders them with the shared
// project-slider block, the same strip as the Residential and Commercial pages. Invalid data stops the build.
// Every project strip shows 5 cards, like Espacio (owner 2026-12-19). The CMS saves the home list with exactly 5 (owner 2026-12-28); the build
// also takes one of 3 or 4 that was stored before that, or that lost a project since.
export const PROJECT_STRIP_COUNT = 5;
export const HOME_PROJECTS_MIN = 3;
export const HOME_PROJECTS_MAX = PROJECT_STRIP_COUNT;

/** The file: a list of ids, or `{ ids, photos }` once a card shows another photo of its project than the cover. */
export const stripOf = (file) => (Array.isArray(file) ? { ids: file, photos: {} } : { ids: file?.ids, photos: file?.photos ?? {} });

// Returns the error list: an array of unique ids that exist in projects.json, `least` to 5 of them.
export function validateHomeProjects(ids, projectIds, least = HOME_PROJECTS_MIN) {
  if (!Array.isArray(ids) || ids.length < least || ids.length > HOME_PROJECTS_MAX) {
    return [`home-projects: need ${least === HOME_PROJECTS_MAX ? least : `${least}-${HOME_PROJECTS_MAX}`} project ids, got ${Array.isArray(ids) ? ids.length : typeof ids}`];
  }
  const errors = [];
  const seen = new Set();
  for (const [index, id] of ids.entries()) {
    if (!projectIds.has(id)) errors.push(`home-projects[${index}]: unknown project ${id}`);
    if (seen.has(id)) errors.push(`home-projects[${index}]: duplicate project ${id}`);
    seen.add(id);
  }
  return errors;
}
