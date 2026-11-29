// Home page News set (news R4): the posts with homeNews: true. The site shows 3 at a time and rotates through the rest.
// Invalid data stops the build.
export const HOME_NEWS_MIN = 3;
export const HOME_NEWS_MAX = 9;

// Posts of the set, newest first (the order without JavaScript).
export const homeNewsSet = (news) => news.filter((post) => post.homeNews === true)
  .toSorted((left, right) => right.published.localeCompare(left.published) || left.id.localeCompare(right.id));

// Returns the error list: 3-9 posts in the set, each with EN (owner 2026-11-29: the set is shared by VI and EN).
export function validateHomeNews(news) {
  const set = homeNewsSet(news);
  const errors = set.length < HOME_NEWS_MIN || set.length > HOME_NEWS_MAX
    ? [`home news: need ${HOME_NEWS_MIN}-${HOME_NEWS_MAX} posts with homeNews, got ${set.length}`] : [];
  for (const post of set) if (post.noEn) errors.push(`home news: ${post.id} has no EN`);
  return errors;
}
