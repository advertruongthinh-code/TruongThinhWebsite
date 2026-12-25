// Text search against /api/search with the keyword fallback (advertising-search R6). Results go to the grid only (R9).
import { keywordOnly, nearMatches, rankSearch } from "../../search/rank.mjs";
import { keywordScores, modelQuery, warmIndex } from "../../search/keywords.mjs";
import cfg from "../../search/score-config.json" with { type: "json" };

// The visitor's words inside the summary line: a long query must not push "similar samples" out of sight (advertising-inquiry R3).
const short = (text) => ([...text].length > 60 ? `${[...text].slice(0, 60).join("")}…` : text);

const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);

// ui: { grid, artifact, locale, copy, announce(text), notice(text, action?), session, signal }
export function createClient(ui) {
  const { grid, artifact, locale, copy } = ui;
  const order = artifact.cards.map((card) => card.id);
  const productOfMap = new Map(artifact.cards.map((card) => [card.id, card.productIds?.[0]]));
  const productOf = (id) => productOfMap.get(id);
  let turn = 0;
  let abort;
  let timers = [];
  let inSearch = false;
  let lastText = "";
  // The last good text answer: the same words again (the search button pressed twice) reuse it instead of spending one of the
  // 30 text searches a minute the Worker allows each visitor (wrangler.static.toml); a rate-limit answer showed "Search error".
  let lastAnswer = null;
  let lastImages = 0;
  // Set by any scroll, tap or key after the keyword results showed: late vector results then wait for a click instead of moving
  // the grid under the visitor. Untouched, the late results replace the keyword ones, so a query ends on the same list however
  // fast the Worker was (2026-11-18 review).
  let touched = false;
  for (const type of ["wheel", "touchmove", "pointerdown", "keydown"]) {
    window.addEventListener(type, () => { touched = true; }, { capture: true, passive: true, signal: ui.signal });
  }

  const clearTimers = () => {
    timers.forEach(clearTimeout);
    timers = [];
  };
  const stop = () => {
    ++turn;
    abort?.abort();
    clearTimers();
  };

  // The line above the grid for the search in hand (advertising-inquiry R3); the grid fills in how many cards it shows.
  const describer = (near = false) => {
    const text = short(lastText);
    return (count) => (near ? copy.near(count, text) : text ? copy.results(count, text) : copy.imageResults(count));
  };
  // Results land inside the filter in use (search-bar R8); a group with none of them keeps its grid, says so and offers all.
  // Near matches are cut after the filter, so a group is not called empty for cards ranked below the cut. True when cards show.
  const show = (ids, { scope, near = false } = {}) => {
    const inScope = grid.idsInScope?.(ids, scope) ?? ids;
    if (!inScope.length) {
      finishEmpty(copy.notInGroup, { label: copy.searchAll, onClick: () => show(ids, { scope: "all", near }) });
      return false;
    }
    const cards = near ? inScope.slice(0, cfg.nearMax) : ids;
    const describe = describer(near);
    grid.setResults(cards, { scope, describe });
    inSearch = true;
    ui.announce(describe(Math.min(cards.length, inScope.length)));
    return true;
  };
  const offer = (ids) => {
    grid.offerResults(ids, { describe: describer(), onShow: () => { inSearch = true; } });
    ui.announce(copy.more);
  };
  const finishEmpty = (note = copy.empty, action) => {
    grid.setPending(false);
    if (inSearch) {
      inSearch = false;
      grid.clearResults(); // its masonry:search-left carries reason "clear" and is ignored
    }
    // It stays until the visitor types or searches: gone after 4 s, the whole catalogue under the typed words read as their results.
    ui.notice(note, { ...action, stay: true });
  };

  // images: JPEG base64 strings from images.mjs. Text alone gets the keyword fallback at 0.8 s; with images the grid waits for
  // the vector scores up to imageWaitMs, then stops waiting, offers a retry and still applies a late answer.
  async function submit({ text = "", images = [] }) {
    text = text.trim().slice(0, 300);
    if (!text && !images.length) return false;
    stop();
    const my = turn;
    // Server trouble keeps a note with "Try again" until the visitor acts (owner 2026-11-23).
    const retry = { label: copy.retry, onClick: () => submit({ text, images }) };
    lastText = text;
    lastImages = images.length;
    ui.session.save({ text, images });
    ui.notice("");
    const keyword = text ? keywordScores(text, locale, artifact) : new Map();
    if (!images.length && [...text].length <= 2) {
      const ids = keywordOnly(keyword, order, cfg);
      ids.length ? show(ids) : finishEmpty();
      return true;
    }
    grid.setPending(true);
    ui.announce(copy.searching);
    const request = abort = new AbortController();
    let shown = null;
    let landed = false; // the keyword results are on the grid, not only in another group
    // Set once the image wait ends: an answer after that goes behind the offer button if the visitor has moved (owner 2026-11-23).
    let late = false;
    if (images.length) {
      timers.push(setTimeout(() => {
        if (my !== turn) return;
        grid.setPending(false);
        ui.notice(copy.slow, retry);
        late = true;
        touched = false;
      }, cfg.timing.imageWaitMs));
    } else {
      timers.push(setTimeout(() => {
        if (my !== turn) return;
        const ids = keywordOnly(keyword, order, cfg);
        if (!ids.length) return;
        shown = ids;
        landed = show(ids);
        touched = false;
      }, cfg.timing.textWaitMs));
      // The model often takes 1.5 to 6 s for a new query (measured on production 2026-11-29); giving up at 3 s showed
      // "Search error" on a first search that would have answered. Giving up counts as server trouble below.
      timers.push(setTimeout(() => request.abort(new DOMException("", "TimeoutError")), cfg.timing.textGiveUpMs));
    }
    let data = !images.length && lastAnswer?.text === text ? lastAnswer.data : null;
    if (!data) try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...(text && { text: modelQuery(text, locale, artifact) }), images }),
        signal: request.signal,
      });
      data = response.ok ? await response.json() : null;
    } catch (error) {
      if (error?.name === "AbortError") return true;
    }
    if (my !== turn) return true;
    clearTimers();
    if (data?.status !== "ok") {
      // Server trouble: keyword results if any, and a note that says so instead of "no match", which would blame the visitor.
      const ids = shown ?? keywordOnly(keyword, order, cfg);
      let note = images.length ? copy.imageTrouble : copy.trouble;
      if (!ids.length) return finishEmpty(note, retry), true;
      const offered = !shown && late && touched;
      if (offered) offer(ids);
      else if (!shown) landed = show(ids);
      // Matches in another group only: "None in this group" with its "Search all" stays, it leads somewhere.
      if (!offered && !landed) return true;
      // With keyword results on the grid "Search error" read as if they were wrong: say what they may lack.
      if (!offered && !images.length) note = copy.partial;
      ui.notice(note, retry);
      // Screen readers hear the results and the trouble, the note alone would hide the count.
      if (!offered) ui.announce(`${describer()(grid.countInScope?.(ids) ?? ids.length)}. ${note}`);
      return true;
    }
    if (!images.length) lastAnswer = { text, data };
    ui.notice("");
    const ranked = rankSearch({ inputs: data.inputs, keyword, config: cfg, catalogOrder: order, productOf });
    if (shown) {
      if (ranked.ids.length && !sameIds(ranked.ids, shown)) {
        if (!touched) show(ranked.ids);
        else offer(ranked.ids);
      }
    } else if (late && touched && ranked.ids.length) {
      offer(ranked.ids);
    } else if (ranked.ids.length) {
      show(ranked.ids);
    } else {
      const near = nearMatches({ inputs: data.inputs, keyword, config: cfg, catalogOrder: order }).ids;
      near.length ? show(near, { near: true }) : finishEmpty();
    }
    return true;
  }

  // Build the keyword index in idle slices once the visitor reaches for the bar, so the first Enter is not one long task.
  let warming = null;
  const warm = () => {
    if (warming) return;
    warming = warmIndex(artifact, locale);
    // Where idle callbacks are missing (Safari, no deadline): 16ms later with a constant 8ms deadline, as before (the loop then builds it all in that task).
    const idle = (fn) => globalThis.TruongThinhEnv.tick.idle((deadline) => fn(deadline ?? { timeRemaining: () => 8 }), undefined, 16);
    const step = (deadline) => {
      while (deadline.timeRemaining() > 4) {
        if (ui.signal?.aborted) return;
        // One small query after the build compiles the scoring path, so the first real search runs warm code too.
        if (warming.next().done) return keywordScores("hop den", locale, artifact);
      }
      idle(step);
    };
    idle(step);
  };

  // Typing during a request cancels it; search runs only on Enter or the button (no search-as-you-type in the spec).
  const cancel = () => {
    if (!abort || abort.signal.aborted) return;
    stop();
    grid.setPending(false);
  };
  // Leave search: the grid already left (filter, history) or is told to (Esc, close).
  const reset = () => {
    stop();
    inSearch = false;
    lastText = "";
    lastImages = 0;
    ui.session.clear();
    ui.announce("");
    ui.notice("");
  };
  return { submit, cancel, reset, stop, warm, get active() { return Boolean(lastText || lastImages); }, get inResults() { return inSearch; } };
}
