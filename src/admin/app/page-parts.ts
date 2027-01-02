// Which page holds a record (cms-editor R2, R4): a hero photo, a client logo and the project strip are records of their own, and the tab, the
// canvas and "Lưu" are about the page that shows them. Pure module; records are named by recordKey.
import { recordKey } from "../../cms/draft-session.ts";

export const HOME = "page-copy:home";
/** The kinds that have no page of their own, in the order of Asset. */
export const PART_TYPES = ["hero-slide", "home-projects", "client-logo"];
/** Pages that other records are a part of. */
export const HAS_PARTS: readonly string[] = [HOME, "page-copy:residential", "page-copy:commercial"];
const slides = new Map<string, string>(); // the page of each hero photo that has been loaded: its id does not say it

export const typeOf = (at: string) => at.slice(0, at.indexOf(":"));
export const idOf = (at: string) => at.slice(at.indexOf(":") + 1);
export const isPart = (at: string) => PART_TYPES.includes(typeOf(at));
export const holdSlide = (id: string, page: string) => void slides.set(recordKey("hero-slide", id), recordKey("page-copy", page));
/** The record itself when it has a page, and a hero photo that is not loaded yet. */
export const pageOf = (at: string): string => (typeOf(at) === "hero-slide" ? slides.get(at) ?? at : isPart(at) ? HOME : at);
