import test from "node:test";
import assert from "node:assert/strict";
import {
  legalTermsContentSchema,
  visibleLegalTermsSections,
} from "./legalTerms";

test("terms sections are filtered by visibility and ordered by sortOrder", () => {
  const sections = [
    { id: "b", title: "B", body: "B", isVisible: true, sortOrder: 2 },
    { id: "a", title: "A", body: "A", isVisible: true, sortOrder: 1 },
    { id: "c", title: "C", body: "C", isVisible: false, sortOrder: 0 },
  ];
  assert.deepEqual(
    visibleLegalTermsSections(sections).map((section) => section.id),
    ["a", "b"],
  );
});

test("terms content requires a title and non-empty section bodies", () => {
  assert.equal(
    legalTermsContentSchema.safeParse({
      title: "الشروط",
      intro: "",
      sections: [],
      isVisible: true,
    }).success,
    true,
  );
  assert.equal(
    legalTermsContentSchema.safeParse({
      title: "",
      intro: "",
      sections: [],
      isVisible: true,
    }).success,
    false,
  );
  assert.equal(
    legalTermsContentSchema.safeParse({
      title: "الشروط",
      intro: "",
      sections: [{ id: "a", title: "A", body: "", sortOrder: 0 }],
      isVisible: true,
    }).success,
    false,
  );
});
