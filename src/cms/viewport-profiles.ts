// Screen profiles of the preview canvas (cms-viewports R1, R8): the list every account starts from. No profile is saved yet, so no check either.
export type DeviceGroup = "mobile" | "tablet" | "desktop";
/** `open`: a record without a saved canvas starts with a viewport of this profile. */
export interface Profile { id: string; name: string; group: DeviceGroup; width: number; height: number; open: boolean }

/** Viewports of one record, a popped-out one included: each runs the site's whole CSS, scripts and motion. */
export const MAX_VIEWPORTS = 4;
export const SIDE = { min: 240, max: 3840 };
export const GROUP_NAMES: Record<DeviceGroup, string> = { mobile: "Điện thoại", tablet: "Tablet", desktop: "Máy tính" };
export const PROFILES: readonly Profile[] = [
  { id: "phone", name: "Điện thoại", group: "mobile", width: 390, height: 844, open: true },
  { id: "tablet", name: "Tablet", group: "tablet", width: 768, height: 1024, open: true },
  { id: "laptop", name: "Laptop", group: "desktop", width: 1440, height: 900, open: true },
  { id: "wide", name: "Màn hình lớn", group: "desktop", width: 1920, height: 1080, open: false },
];
