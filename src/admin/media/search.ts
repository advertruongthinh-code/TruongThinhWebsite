// The search box of the Media panel (cms-editor-media R9): by the words of the media at once, then by what the photos show. No question goes
// into an address: those are logged.
import { useEffect, useState } from "react";
import { fold } from "../../cms/fold.ts";
import { keywordScores, modelQuery } from "../../search/keywords.mjs";
import config from "../../search/score-config.json" with { type: "json" };
import { call } from "../api.js";

interface Words { id: string; altVi: string | null; altEn: string | null; tags: string[] }
/** What the user asks for: words, or a photo (JPEG in base64). `problem`: why the photo that was given is not used. */
export interface Ask { text: string; shot?: string; problem?: string }

const catalog = (words: Words[]) => ({ cards: words.map(({ id, altVi, altEn, tags }) => ({ id, titleVi: tags.join(", "), titleEn: tags.join(", "), media: { altVi, altEn } })) });
/** The ids whose name, alts or tags match, the nearest first; the matching of the site's search. */
export function matches(text: string, words: Words[], of = catalog(words)) {
  const typed = fold(text.trim());
  if (words.some(({ id }) => id === typed)) return [typed];
  const [vi, en] = (["vi", "en"] as const).map((locale) => keywordScores(text, locale, of));
  return words.map(({ id, altVi, altEn, tags }) => ({ id, score: fold([id, altVi, altEn, ...tags].join(" ")).includes(typed) ? 1 : Math.max(vi.get(id) ?? 0, en.get(id) ?? 0) }))
    .filter(({ score }) => score >= config.keywordMin).sort((a, b) => b.score - a.score).map(({ id }) => id);
}

const TYPING_MS = 250;
const PAUSE_MS = 800;
/** `ids`: what was found, with commas between; null for the whole library. */
const NONE = { ids: null as string | null, busy: false, problem: "" };

export function useSearch(ask: Ask) {
  const [found, setFound] = useState(NONE);
  const [entered, setEntered] = useState<{ ask: Ask }>();
  useEffect(() => {
    const { text, shot } = ask;
    if (!text.trim() && !shot) return setFound(NONE);
    let late = false;
    const until = (ms: number) => entered?.ask !== ask && new Promise((resolve) => setTimeout(resolve, ms));
    void (async () => {
      let own: string[] | null = null;
      let body: object = { images: [shot] };
      if (!shot) {
        await until(TYPING_MS);
        if (late) return;
        const { error, data } = await call("media-list", { query: { words: 1 } });
        if (late) return;
        if (error) return setFound({ ids: "", busy: false, problem: "Chưa tải được thư viện, nhấn Enter để tìm lại." });
        const of = catalog(data);
        own = matches(text, data, of);
        const busy = text.trim().length > 2; // as on the site, two letters say nothing to the model
        setFound({ ids: own.join(), busy, problem: "" });
        if (!busy) return;
        body = { text: modelQuery(text, "vi", of) };
        await until(PAUSE_MS - TYPING_MS);
        if (late) return;
      } else setFound((now) => ({ ...now, busy: true, problem: "" }));
      const { error, data } = await call("media-search", { body, quiet: true });
      if (late) return;
      if (error) return setFound({ ids: own && own.join(), busy: false, problem: shot ? "Tìm bằng ảnh đang lỗi, thử lại sau." : "Tìm theo nghĩa đang lỗi, chỉ có kết quả theo tên, alt, tag." });
      setFound({ ids: [...new Set([...own ?? [], ...data.ids])].join(), busy: false, problem: "" });
    })();
    return () => { late = true; };
  }, [ask, entered]);
  /** Enter: asks at once, and again after a failure. */
  return { ...found, now: () => setEntered({ ask }) };
}
