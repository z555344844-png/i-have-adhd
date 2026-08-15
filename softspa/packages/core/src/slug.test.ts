import { describe, expect, it } from "vitest";
import { parsePathSegment, slugify, toPathSegment } from "./slug.js";

describe("slugify", () => {
  it("keeps Arabic readable", () => {
    expect(slugify("حمّام مغربي")).toBe("حمام-مغربي");
    expect(slugify("العناية بالبشرة")).toBe("العنايه-بالبشره");
  });

  it("normalises alef and yeh variants so one service gets one URL", () => {
    expect(slugify("إسترخاء")).toBe(slugify("استرخاء"));
    expect(slugify("مساج علاجى")).toBe(slugify("مساج علاجي"));
  });

  it("handles English", () => {
    expect(slugify("Moroccan Bath")).toBe("moroccan-bath");
    expect(slugify("  Deep-Tissue   Massage!  ")).toBe("deep-tissue-massage");
  });

  it("collapses separators and trims", () => {
    expect(slugify("a -- b")).toBe("a-b");
    expect(slugify("---")).toBe("");
  });
});

describe("path segments", () => {
  it("carries the Odoo id so a rename never 404s", () => {
    const segment = toPathSegment(42, "حمّام مغربي");
    expect(segment).toBe("حمام-مغربي-42");
    expect(parsePathSegment(segment)).toEqual({ id: 42, slug: "حمام-مغربي" });
  });

  it("still resolves when the slug is stale or missing", () => {
    expect(parsePathSegment("something-else-entirely-42")).toEqual({
      id: 42,
      slug: "something-else-entirely",
    });
    expect(parsePathSegment("42")).toEqual({ id: 42, slug: "" });
  });

  it("handles percent-encoded Arabic from the browser", () => {
    const encoded = encodeURIComponent("حمام-مغربي-42");
    expect(parsePathSegment(encoded)).toEqual({ id: 42, slug: "حمام-مغربي" });
  });

  it("rejects segments without a usable id", () => {
    expect(parsePathSegment("no-id-here")).toBeNull();
    expect(parsePathSegment("service-0")).toBeNull();
  });
});
