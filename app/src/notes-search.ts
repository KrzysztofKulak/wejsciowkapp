/**
 * Keyword search over the user's notes for "Pan Mądraliński" – retrieval without a vector database.
 * Chunks: cheatsheet sections (split at ## / ### headings) and the note quotes stored with the questions.
 * Ranking: BM25 over crudely stemmed Polish words (diacritics folded, long words cut to a 6-letter prefix,
 * so „sprężyny”, „sprężyną” and „sprężynę” all match).
 */

export type Chunk = {
  id: string;
  /** Where it comes from, shown to the user, e.g. „Wykłady – … · Wykład 7 › Prawo efektu”. */
  label: string;
  kind: "ściąga" | "notatki";
  text: string;
};
export type Hit = { chunk: Chunk; score: number };

const STOP = new Set(
  "a aby albo ale bo by byc byl byla bylo czy co czym dla do gdy gdzie i ich im jak jaka jaki jakie jako je jego jej jest juz ktora ktore ktory lub ma moze na nad nie niz o od oraz po pod przez przy sa sie ta tak tam te tego tej tez to tu tym u w we z za ze zas jesli kiedy ktorych ktorym miedzy jakim jakiej czego".split(" "),
);

export function normalize(s: string): string {
  return s.toLowerCase().replace(/ł/g, "l").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Lowercase, fold diacritics, drop stop words, cut long words to a prefix (a cheap Polish stemmer). */
export function tokenize(s: string): string[] {
  const out: string[] = [];
  for (const w of normalize(s).split(/[^a-z0-9]+/)) {
    if (w.length < 2 || STOP.has(w)) continue; // single letters and digits match everything
    out.push(w.length >= 7 ? w.slice(0, 6) : w.length === 6 ? w.slice(0, 5) : w);
  }
  return out;
}

/** Splits a cheatsheet into heading sections (long ones into ~1200-character pieces), each labelled with its heading. */
export function chunkMarkdown(md: string, label: string, idPrefix: string): Chunk[] {
  const chunks: Chunk[] = [];
  let heading = "";
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").replace(/<[^>]+>/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    buf = [];
    if (text.length < 40) return;
    const pieces: string[] = [];
    let cur = "";
    for (const para of text.split(/\n(?=[-*|>]|\n)/)) {
      if (cur && cur.length + para.length > 1200) {
        pieces.push(cur);
        cur = "";
      }
      cur += (cur ? "\n" : "") + para;
    }
    if (cur) pieces.push(cur);
    for (const p of pieces)
      chunks.push({ id: `${idPrefix}${chunks.length}`, label: heading ? `${label} › ${heading}` : label, kind: "ściąga", text: (heading ? `${heading}\n` : "") + p });
  };
  for (const line of md.split("\n")) {
    const m = /^#{2,4}\s+(.*)$/.exec(line);
    if (m) {
      flush();
      heading = m[1].replace(/[*_`]/g, "").trim();
    } else buf.push(line);
  }
  flush();
  return chunks;
}

export class NotesIndex {
  private docs: { chunk: Chunk; tf: Map<string, number>; len: number }[] = [];
  private df = new Map<string, number>();
  private avgLen = 1;
  readonly byId = new Map<string, Chunk>();

  constructor(chunks: Chunk[]) {
    for (const chunk of chunks) {
      // the section heading counts twice: it names what the section is about
      const head = chunk.text.split("\n", 1)[0];
      const toks = tokenize(`${head} ${chunk.text}`);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      this.docs.push({ chunk, tf, len: toks.length });
      this.byId.set(chunk.id, chunk);
    }
    this.avgLen = this.docs.reduce((n, d) => n + d.len, 0) / Math.max(1, this.docs.length);
  }

  get size() {
    return this.docs.length;
  }

  search(query: string, k = 8): Hit[] {
    const terms = [...new Set(tokenize(query))];
    if (!terms.length) return [];
    const N = this.docs.length;
    const k1 = 1.2, b = 0.75;
    const hits: Hit[] = [];
    for (const d of this.docs) {
      let score = 0;
      let matched = 0;
      for (const t of terms) {
        const f = d.tf.get(t);
        if (!f) continue;
        matched++;
        const df = this.df.get(t) ?? 0;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        score += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / this.avgLen));
      }
      // prefer fragments that contain more of the query's words, not just one frequent one
      if (score > 0) hits.push({ chunk: d.chunk, score: score * (1 + matched / terms.length) });
    }
    return hits.sort((a, c) => c.score - a.score).slice(0, k);
  }
}
