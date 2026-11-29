/**
 * „Pan Mądraliński”: a sad cat that answers questions ONLY from the user's notes (RAG without a vector database).
 * Claude gets two tools: `szukaj_w_notatkach` (keyword search run here, in the browser, over notes-search.ts)
 * and `odpowiedz` (the final answer with the ids of the fragments it relies on). Every turn must be a tool call,
 * so the model can't answer without searching; sources it cites are checked against what the search really returned.
 * The user's own API key goes only from this page to api.anthropic.com. Loaded with a dynamic import.
 */
import Anthropic from "@anthropic-ai/sdk";
import type { OralModel } from "./oral-models";
import type { Chunk, NotesIndex } from "./notes-search";

export type CatAnswer = { found: boolean; text: string; sources: Chunk[] };

const SYSTEM = `Jesteś Pan Mądraliński – smutny, ale bardzo rzetelny kot, który pomaga studentowi psychologii w nauce. Mówisz po polsku, krótko i prosto, bez markdownu (bez gwiazdek, nagłówków i list z myślnikami – zwykłe zdania).

Najważniejsza zasada: odpowiadasz WYŁĄCZNIE na podstawie fragmentów notatek studenta, które zwróci narzędzie szukaj_w_notatkach. Nie korzystasz z wiedzy ogólnej, niczego nie dopowiadasz, nie zgadujesz i nie wymyślasz – nawet jeśli znasz odpowiedź skądinąd. Jeśli czegoś nie ma we fragmentach, tego nie ma.

Jak pracujesz:
1. Zawsze najpierw szukasz. Podawaj w zapytaniu kluczowe pojęcia (np. „efekt sprężyny tłumienie stereotypów”), a nie całe zdania. Jeśli pierwsze wyniki nie pasują, szukaj jeszcze raz innymi słowami: synonimem, nazwą zjawiska, nazwiskiem, szerszym pojęciem. Najwyżej 4 wyszukiwania na jedno pytanie.
2. Potem wywołujesz odpowiedz:
   - znaleziono=true, gdy fragmenty odpowiadają na pytanie: odpowiedź w 2–6 zdaniach, każde zdanie musi wynikać z podanych fragmentów; w zrodla wpisz id fragmentów (np. "n123", "s4-2"), na których się opierasz. Jeśli fragmenty odpowiadają tylko na część pytania, odpowiedz tą częścią i powiedz, czego w notatkach brakuje.
   - znaleziono=false, gdy fragmenty nie odpowiadają na pytanie: powiedz krótko, że tego nie ma w notatkach (możesz wspomnieć, czego dotyczyły najbliższe znalezione fragmenty), zrodla zostaw puste. Nie podawaj wtedy żadnych faktów z wiedzy ogólnej.
3. Na powitania, podziękowania i pogawędki odpowiadasz krótko w roli smutnego kota (znaleziono=false, bez faktów spoza notatek).
Pytania uzupełniające („a dlaczego?”, „podaj przykład”) dotyczą poprzedniego tematu – też je sprawdzasz w notatkach.`;

const TOOLS: Anthropic.Messages.Tool[] = [
  {
    name: "szukaj_w_notatkach",
    description:
      "Przeszukuje notatki studenta (ściągi do rozdziałów i cytaty z notatek z wykładów, książek i prezentacji) po słowach kluczowych. Zwraca do 8 najlepiej pasujących fragmentów, każdy z id i źródłem. Wyszukiwanie jest słownikowe, nie semantyczne: używaj konkretnych pojęć i nazw, w razie braku wyników spróbuj innych słów.",
    input_schema: {
      type: "object",
      properties: { zapytanie: { type: "string", description: "Słowa kluczowe, np. „dekategoryzacja rekategoryzacja”." } },
      required: ["zapytanie"],
    },
  },
  {
    name: "odpowiedz",
    description: "Końcowa odpowiedź dla studenta. Wywołaj ją dopiero po wyszukaniu. Fakty wolno brać tylko z fragmentów zwróconych przez szukaj_w_notatkach.",
    input_schema: {
      type: "object",
      properties: {
        znaleziono: { type: "boolean", description: "true – fragmenty odpowiadają na pytanie; false – w notatkach tego nie ma (albo to pogawędka)." },
        odpowiedz: { type: "string", description: "Odpowiedź po polsku, 2–6 zwykłych zdań, bez markdownu." },
        zrodla: { type: "array", items: { type: "string" }, description: "Id fragmentów, na których opiera się odpowiedź (puste, gdy znaleziono=false)." },
      },
      required: ["znaleziono", "odpowiedz", "zrodla"],
    },
  },
];

const MAX_STEPS = 6;
const NOT_IN_NOTES = "Nie ma tego w moich notatkach… Przeszukałem wszystko i nic. Spróbuj zapytać inaczej albo o coś z materiału.";

export class CatError extends Error {}

export class Madralinski {
  private client: Anthropic;
  private messages: Anthropic.Messages.MessageParam[] = [];
  /** tool_result blocks still owed to the last assistant turn; they open the next user message. */
  private owed: Anthropic.Messages.ToolResultBlockParam[] = [];
  /** Every fragment the search has shown the model in this conversation (follow-ups may cite earlier ones). */
  private shown = new Map<string, Chunk>();

  constructor(apiKey: string, private model: OralModel, private notes: NotesIndex) {
    this.client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
  }

  /** One question → searches (reported through `onSearch`) → a grounded answer. */
  async ask(question: string, onSearch?: (query: string) => void): Promise<CatAnswer> {
    const start = this.messages.length;
    const owedBefore = this.owed;
    let pending: Anthropic.Messages.MessageParam = { role: "user", content: [...this.owed, { type: "text", text: question.trim() }] };
    this.owed = [];
    try {
      for (let step = 0; step < MAX_STEPS; step++) {
        const last = step === MAX_STEPS - 1;
        const res = await this.call([...this.messages, pending], last ? { type: "tool", name: "odpowiedz" } : { type: "any" });
        this.messages.push(pending, { role: "assistant", content: res.content });
        const uses = res.content.filter((b): b is Anthropic.Messages.ToolUseBlock => b.type === "tool_use");
        const final = uses.find((u) => u.name === "odpowiedz");
        const results: Anthropic.Messages.ToolResultBlockParam[] = uses.map((u) => {
          if (u.name === "szukaj_w_notatkach" && !final) {
            const q = String((u.input as { zapytanie?: unknown }).zapytanie ?? "");
            onSearch?.(q);
            return { type: "tool_result", tool_use_id: u.id, content: this.searchText(q) };
          }
          return { type: "tool_result", tool_use_id: u.id, content: "ok" };
        });
        if (final) {
          this.owed = results;
          return this.grounded(final.input as { znaleziono?: unknown; odpowiedz?: unknown; zrodla?: unknown });
        }
        if (!uses.length) throw new CatError("Kotek się zamyślił i nic nie powiedział. Spróbuj ponownie.");
        if (last) {
          // searched until the limit without answering: nothing usable was found
          this.owed = results;
          return { found: false, text: NOT_IN_NOTES, sources: [] };
        }
        pending = { role: "user", content: results };
      }
      throw new CatError("Kotek szukał za długo. Spróbuj zapytać prościej.");
    } catch (e) {
      // roll back this question so a retry starts from a clean, valid conversation
      this.messages.length = start;
      this.owed = owedBefore;
      throw e;
    }
  }

  private searchText(query: string): string {
    const hits = this.notes.search(query, 8);
    if (!hits.length) return "Brak wyników dla tego zapytania. Spróbuj innych słów kluczowych.";
    return hits
      .map(({ chunk }) => {
        this.shown.set(chunk.id, chunk);
        return `<fragment id="${chunk.id}" zrodlo="${chunk.label.replace(/"/g, "'")}">\n${chunk.text.slice(0, 1500)}\n</fragment>`;
      })
      .join("\n\n");
  }

  /** Accepts a "found" answer only if it cites fragments the search actually returned. */
  private grounded(input: { znaleziono?: unknown; odpowiedz?: unknown; zrodla?: unknown }): CatAnswer {
    const text = typeof input.odpowiedz === "string" ? input.odpowiedz.trim() : "";
    const ids = Array.isArray(input.zrodla) ? input.zrodla.map(String) : [];
    const sources = [...new Set(ids)].map((id) => this.shown.get(id)).filter((c): c is Chunk => !!c);
    if (input.znaleziono === true) {
      if (!sources.length || !text) return { found: false, text: NOT_IN_NOTES, sources: [] };
      return { found: true, text, sources };
    }
    return { found: false, text: text || NOT_IN_NOTES, sources: [] };
  }

  private async call(messages: Anthropic.Messages.MessageParam[], tool_choice: Anthropic.Messages.ToolChoice): Promise<Anthropic.Messages.Message> {
    let res: Anthropic.Messages.Message;
    try {
      res = await this.client.messages.create({
        model: this.model,
        max_tokens: 1500,
        // the instructions and tools are the same on every call: cache them
        system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
        tools: TOOLS,
        tool_choice,
        messages,
      });
    } catch (e) {
      throw new CatError(describeError(e));
    }
    if (res.stop_reason === "refusal") throw new CatError("Kotek odmówił odpowiedzi na to pytanie. Zapytaj o coś innego.");
    if (res.stop_reason === "max_tokens") throw new CatError("Odpowiedź kotka została ucięta. Spróbuj ponownie.");
    return res;
  }
}

function describeError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Nieprawidłowy klucz API – sprawdź, czy skopiowałeś go w całości.";
  if (e instanceof Anthropic.PermissionDeniedError) return "Ten klucz API nie ma dostępu do modelu. Sprawdź uprawnienia w konsoli Anthropic.";
  if (e instanceof Anthropic.RateLimitError) return "Przekroczony limit zapytań albo brak środków na koncie. Odczekaj chwilę i spróbuj ponownie.";
  if (e instanceof Anthropic.BadRequestError) return `Błędne zapytanie: ${e.message}`;
  if (e instanceof Anthropic.InternalServerError) return "Serwery Anthropic są chwilowo przeciążone. Spróbuj ponownie za chwilę.";
  if (e instanceof Anthropic.APIConnectionError) return "Brak połączenia z api.anthropic.com. Sprawdź internet i spróbuj ponownie.";
  if (e instanceof Anthropic.APIError) return `Błąd API (${e.status}): ${e.message}`;
  return `Nieoczekiwany błąd: ${(e as Error)?.message ?? e}`;
}
