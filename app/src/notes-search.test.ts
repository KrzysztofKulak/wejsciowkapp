import { describe, expect, it } from "vitest";
import { NotesIndex, chunkMarkdown, tokenize } from "./notes-search";

describe("notes search (Pan Mądraliński)", () => {
  it("folds diacritics and Polish inflection to a shared stem", () => {
    expect(tokenize("sprężyny")).toEqual(tokenize("sprężyną"));
    expect(tokenize("efektu")).toEqual(tokenize("efekt"));
    expect(tokenize("Co to jest dekategoryzacja?")).toEqual(tokenize("dekategoryzacji"));
  });

  it("splits a cheatsheet into labelled heading sections", () => {
    const md = "## Efekt sprężyny\n\n- Tłumiony stereotyp wraca silniej, gdy przestajemy się kontrolować.\n\n## Teoria kontaktu\n\n- Kontakt redukuje uprzedzenia przy podobnym statusie i wspólnych celach.";
    const chunks = chunkMarkdown(md, "R19", "s0-");
    expect(chunks.map((c) => c.label)).toEqual(["R19 › Efekt sprężyny", "R19 › Teoria kontaktu"]);
    expect(new Set(chunks.map((c) => c.id)).size).toBe(2);
  });

  it("ranks the fragment about the asked concept first, and finds nothing for unrelated words", () => {
    const idx = new NotesIndex([
      ...chunkMarkdown("## Efekt sprężyny\n\nTłumiony stereotyp wraca silniej, gdy przestajemy się kontrolować.", "R19", "a-"),
      ...chunkMarkdown("## Teoria kontaktu\n\nKontakt redukuje uprzedzenia przy podobnym statusie i wspólnych celach.", "R19", "b-"),
      { id: "n1", label: "Wykład 7", kind: "notatki", text: "Prawo efektu: zachowanie dające zadowolenie jest częściej powtarzane." },
    ]);
    expect(idx.search("Co to jest efekt sprężyny?")[0].chunk.id).toBe("a-0");
    expect(idx.search("prawo efektu")[0].chunk.id).toBe("n1");
    expect(idx.search("mundial piłka nożna")).toEqual([]);
  });
});
