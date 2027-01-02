// The text buttons (cms-editor R5): node --test tests/cms/mark-tools.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import { listHtml, markedInner, marksErrors, parseMarks, plainText } from "../../src/cms/inline-marks.ts";
import { isIndented, isTied, linkOf, listAt, looksOf, setLink, toggleIndent, toggleList, toggleLook, toggleTied } from "../../src/cms/mark-tools.ts";

/** "a [b] c": the text with its selection between the brackets ‹ and ›. */
const at = (marked) => ({ text: marked.replace(/[‹›]/g, ""), from: marked.indexOf("‹"), to: marked.indexOf("›") - 1 });
const shown = (result) => result && `${result.text.slice(0, result.from)}‹${result.text.slice(result.from, result.to)}›${result.text.slice(result.to)}`;
const look = (marked, mark) => shown(toggleLook(at(marked), mark));

test("a button puts its mark on the selected words and takes it away again", () => {
  assert.equal(look("Nội thất ‹gỗ sồi› đẹp", "b"), "Nội thất **‹gỗ sồi›** đẹp");
  assert.equal(look("Nội thất **‹gỗ sồi›** đẹp", "b"), "Nội thất ‹gỗ sồi› đẹp");
  assert.equal(look("25 m‹2›", "sup"), "25 m^‹2›^");
  assert.equal(look("một ‹hai\nba› bốn", "u"), "một __‹hai__\n__ba›__ bốn", "a mark ends with its line");
  assert.equal(look("**một ‹hai› ba**", "b"), "**một **‹hai›** ba**");
});

test("bold, italic and underline lie on the same words, always written in one order", () => {
  let now = at("một ‹hai› ba");
  for (const mark of ["u", "b", "i"]) now = toggleLook(now, mark);
  assert.equal(shown(now), "một ***__‹hai›__*** ba");
  assert.deepEqual(looksOf(now), ["b", "i", "u"]);
  assert.equal(shown(toggleLook(now, "i")), "một **__‹hai›__** ba");
  assert.deepEqual(looksOf(at("một ‹**hai** ba›")), [], "only what all of it has");
});

test("without a selection the word at the caret is meant", () => {
  assert.equal(look("gỗ sồ‹›i đẹp", "b"), "gỗ **‹sồi›** đẹp");
  assert.equal(look("gỗ **sồi‹›** đẹp", "b"), "gỗ ‹sồi› đẹp");
  assert.equal(look("gỗ ‹› đẹp", "b"), null);
  assert.equal(look("25 m2‹›", "sup"), "25 m^‹2›^", "the number just typed (cms-editor R5)");
});

test("links, superscripts and open marks are left alone", () => {
  assert.equal(look("‹xem [bài](page:home) này›", "b"), "**‹xem **[bài](page:home)** này›**");
  assert.equal(look("‹m^2^›", "i"), "*‹m*^2›^");
  assert.equal(toggleLook(at("‹một› **hai"), "b"), null);
  const linked = setLink(at("xem ‹*bài*› này"), "page:news/a");
  assert.equal(shown(linked), "xem [‹bài›](page:news/a) này");
  assert.equal(linkOf(linked), "page:news/a");
  assert.equal(shown(setLink(linked, "")), "xem ‹bài› này");
});

test("a list takes whole paragraphs, a number list counts", () => {
  const body = at("mở\n\nmột‹\nh›ai\n\nkết");
  assert.equal(toggleList(body, "ul").text, "mở\n\n• một\n• hai\n\nkết");
  const numbers = toggleList(toggleList(body, "ul"), "ol");
  assert.equal(numbers.text, "mở\n\n1. một\n2. hai\n\nkết");
  assert.equal(listAt(numbers), "ol");
  assert.equal(toggleList(numbers, "ol").text, body.text);
});

test("tied words stay on one line until the button is pressed again", () => {
  const tied = toggleTied(at("‹gỗ sồi Mỹ› đẹp"));
  assert.equal(tied.text, "gỗ\u00a0sồi\u00a0Mỹ đẹp");
  assert.ok(isTied(tied));
  assert.equal(toggleTied(tied).text, "gỗ sồi Mỹ đẹp");
});

test("whatever is pressed on whatever text, the words stay and the marks can be read", () => {
  let seed = 7;
  const random = (below) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return Math.floor((seed / 2 ** 31) * below); };
  const pieces = ["a", "b ", "_", "\\", "\\*", "\\_", " ", "\n", "^", "x", "[", "ổ"];
  for (let run = 0; run < 400; run += 1) {
    const typed = Array.from({ length: 1 + random(9) }, () => pieces[random(pieces.length)]).join("");
    if (marksErrors(typed, typed, "body").length) continue;
    let now = { text: typed, from: 0, to: typed.length };
    for (let step = 0; step < 6; step += 1) {
      const from = random(now.text.length + 1);
      now = toggleLook({ text: now.text, from, to: from + random(now.text.length - from + 1) }, ["b", "i", "u", "sup"][random(4)]) ?? now;
      assert.equal(plainText(now.text), plainText(typed), JSON.stringify([typed, now.text]));
      assert.doesNotThrow(() => parseMarks(now.text), JSON.stringify([typed, now.text]));
    }
  }
});

test("the site draws underline, and styles that lie on the same words, with the words in the innermost element", () => {
  assert.equal(markedInner("***__gỗ__***", "***__oak__***"), '<strong><em><u data-en="oak" data-vi="gỗ" data-seg>gỗ</u></em></strong>');
  assert.match(listHtml("• __một__", "• __one__"), /<li><u data-en="one"/);
  assert.equal(markedInner("a_b \\__c", "a_b \\__c"), '<span data-en="a_b\u00a0__c" data-vi="a_b\u00a0__c" data-seg>a_b\u00a0__c</span>');
  assert.equal(marksErrors("**__gỗ__**", "__**oak**__", "title")[0].code, "mark-nested");
  assert.equal(marksErrors("**gỗ**", "__oak__", "small")[0].code, "marks-mismatch");
});

test("in a description a list and an indent are of the selected lines only", () => {
  const list = (marked, tag) => toggleList(at(marked), tag, true);
  assert.equal(list("Mở\n‹Một\nHai›\nKết", "ul").text, "Mở\n• Một\n• Hai\nKết");
  assert.equal(list("1. Một\n‹Hai›", "ol").text, "1. Một\n2. Hai", "goes on from the item above");
  assert.equal(list("Mở\n‹• Một›", "ul").text, "Mở\nMột");
  assert.equal(list("\t‹Một›", "ul").text, "• Một", "an item has no tab");
  const indented = toggleIndent(at("Mở\n‹Một›"));
  assert.equal(indented.text, "Mở\n\tMột");
  assert.ok(isIndented(indented));
  assert.equal(toggleIndent(indented).text, "Mở\nMột");
  assert.equal(toggleIndent(at("• ‹Một›")), null, "a list has its own indent");
  assert.equal(shown(toggleLook(at("\t‹Một› hai"), "b")), "\t**‹Một›** hai");
});
