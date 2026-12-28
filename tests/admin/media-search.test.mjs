// The search of the Media panel by the words of the media (cms-editor-media R9): the browser's part, before the model answers.
import assert from "node:assert/strict";
import test from "node:test";
import { matches } from "../../src/admin/media/search.ts";

const LIBRARY = [
  { id: "thu-vien-02", altVi: "Hộp đèn tròn trước quán", altEn: "Round light box", tags: [] },
  { id: "thu-vien-01", altVi: "Bảng hiệu Hoàng Kim", altEn: "Hoang Kim sign", tags: ["tiệm bánh"] },
  { id: "bep-go-01", altVi: "", altEn: null, tags: [] },
  { id: "thu-vien-03", altVi: "Bảng chữ nổi 100%", altEn: "Raised letters", tags: ["óc chó"] },
];

test("a media is found by its name, alts and tags: without marks, with one word wrong, by a word that means the same", () => {
  const cases = {
    "hoang kim": ["thu-vien-01"], "HOÀNG KIM": ["thu-vien-01"], "tiem banh": ["thu-vien-01"], "light box": ["thu-vien-02"], "bep-go": ["bep-go-01"], "thu-vien-01": ["thu-vien-01"], "100%": ["thu-vien-03"],
    "hoopj ddenf": ["thu-vien-02"], "hộp đèm": ["thu-vien-02"], "biển hiệu": ["thu-vien-01"], "oc cho": ["thu-vien-03"], "con mèo": [], "thu-vien-0": ["thu-vien-02", "thu-vien-01", "thu-vien-03"],
  };
  for (const [text, ids] of Object.entries(cases)) assert.deepEqual(matches(text, LIBRARY), ids, text);
});

test("the nearest words come first", () => {
  assert.deepEqual(matches("bảng hiệu", [{ id: "a", altVi: "Biển hiệu cũ", altEn: "", tags: [] }, ...LIBRARY]).slice(0, 2), ["thu-vien-01", "a"]);
});
