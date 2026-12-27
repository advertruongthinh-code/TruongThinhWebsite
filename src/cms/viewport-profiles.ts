// Screen profiles of the preview canvas (cms-viewports R1, R8): the list the CMS starts with, and what the owner may save in its place.
export type DeviceGroup = "mobile" | "tablet" | "desktop";
/** `open`: a record without a saved canvas starts with a viewport of this profile. */
export interface Profile { id: string; name: string; group: DeviceGroup; width: number; height: number; open: boolean }

/** Viewports of one record, a popped-out one included: each runs the site's whole CSS, scripts and motion. */
export const MAX_VIEWPORTS = 4;
export const SIDE = { min: 240, max: 3840 };
export const GROUP_NAMES: Record<DeviceGroup, string> = { mobile: "Điện thoại", tablet: "Tablet", desktop: "Máy tính" };
/** The list until the owner saves one. */
export const PROFILES: readonly Profile[] = [
  { id: "phone", name: "Điện thoại", group: "mobile", width: 390, height: 844, open: true },
  { id: "tablet", name: "Tablet", group: "tablet", width: 768, height: 1024, open: true },
  { id: "laptop", name: "Laptop", group: "desktop", width: 1440, height: 900, open: true },
  { id: "wide", name: "Màn hình lớn", group: "desktop", width: 1920, height: 1080, open: false },
];

export const MAX_PROFILES = 40;
const isSide = (value: unknown): boolean => Number.isInteger(value) && (value as number) >= SIDE.min && (value as number) <= SIDE.max;

/** What is wrong with a list of profiles, "" when it can be saved. */
export function profilesProblem(list: unknown): "" | "profiles" | "name" | "side" | "open" | "none-open" {
  if (!Array.isArray(list) || list.length > MAX_PROFILES || new Set(list.map((profile) => profile?.id)).size < list.length
    || !list.every((profile) => typeof profile?.id === "string" && /^[\w-]{1,40}$/.test(profile.id) && typeof profile.name === "string" && Object.hasOwn(GROUP_NAMES, profile.group) && typeof profile.open === "boolean")) return "profiles";
  if (!list.every(({ name }) => name.trim() && name.length <= 40)) return "name";
  if (!list.every(({ width, height }) => isSide(width) && isSide(height))) return "side";
  const open = list.filter((profile) => profile.open).length;
  return open > MAX_VIEWPORTS ? "open" : open ? "" : "none-open";
}
