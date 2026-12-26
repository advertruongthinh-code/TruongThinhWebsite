// DOM helpers of the editor. Text always goes in through text nodes (append of a string), never innerHTML (CMS plan E-b rules).
export const h = (tag, props = {}, ...children) => {
  const node = document.createElement(tag);
  // aria-* and data-* have no JS property of their own name: they go in as attributes (the camel-case ariaPressed form still works as a property).
  for (const [name, value] of Object.entries(props)) (/^(?:aria|data)-/.test(name) ? node.setAttribute(name, value) : (node[name] = value));
  node.append(...children.flat().filter((child) => child != null && child !== false));
  return node;
};

const DATE = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
const CLOCK = new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit" });
// "23/11/2026 22:47"
export const time = (iso) => (iso ? `${DATE.format(new Date(iso))} ${CLOCK.format(new Date(iso))}` : "");
/** The same in the room of a list row: "22:47" today, "23/11" this year, "23/11/2026" before. */
export const shortTime = (iso, now = new Date()) => {
  if (!iso) return "";
  const at = new Date(iso);
  if (at.toDateString() === now.toDateString()) return CLOCK.format(at);
  return DATE.format(at).slice(0, at.getFullYear() === now.getFullYear() ? 5 : undefined); // without the year vi-VN writes "23-11"
};
