import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { aiContext } from "./context";
import { checkDraft, GeneratedEvent, type Venue } from "./schema";

// Spec D1: Claude generates the whole event draft as validated JSON. If validation fails it
// retries once with the errors in the prompt; if that fails too, a template is used.
const MODEL = "claude-sonnet-5-5"; // named in the spec (section 2)

const SYSTEM = `You set up events for organizers on biletzel, a ticketing platform for concerts and festivals.
From the organizer's short description, produce a complete, realistic event draft.

Rules:
- Base every number on the CONTEXT you are given (venues and comparable events). Each "why" field is ONE sentence that cites concrete context numbers (e.g. "3 similar rock events in Cluj sold at 89–119 RON, in 17 days on average").
- venue_id must be the id of one venue from CONTEXT.venues; total ticket quantity must not exceed its capacity.
- Price waves: "Early Bird" (wave 0), "Wave 1" (wave 1), "Wave 2" (wave 2), cheapest first; optionally "VIP" with wave null. Prices are whole numbers in the city's currency (RON in Romania, EUR elsewhere).
- Launch plan: 24-hour presale for followers, then general sale; queue rate ≈ concurrent checkouts / average checkout minutes.
- Upsells: parking only for venues of 1,000+ people; merch for most events.
- Write description_en in English and description_ro in Romanian (2–3 sentences each), and a short social post in the organizer's language.
- All names in the draft are invented; never use real artists, brands or venues.`;

export type GenerateResult = { draft: GeneratedEvent; source: "ai" | "template"; attempts: number; problems?: string[] };

export function aiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export async function generateEventDraft(prompt: string, focus?: "prices" | "description"): Promise<GenerateResult> {
  const ctx = await aiContext(prompt);
  if (!aiConfigured()) return { draft: templateDraft(prompt, ctx.venues.length ? ctx.venues : ctx.allVenues), source: "template", attempts: 0 };

  const client = new Anthropic();
  const today = new Date().toISOString().slice(0, 10);
  const contextJson = JSON.stringify({ today, venues: ctx.venues.length ? ctx.venues : ctx.allVenues, comparable_events: ctx.comparable });
  const focusLine = focus ? `\nThe organizer asked to regenerate only the ${focus}; keep everything else sensible.` : "";
  let problems: string[] = [];

  for (let attempt = 1; attempt <= 2; attempt++) {
    const retry = problems.length ? `\n\nYour previous draft was rejected:\n- ${problems.join("\n- ")}\nFix these problems.` : "";
    try {
      const response = await client.messages.parse({
        model: MODEL,
        max_tokens: 8000,
        output_config: { effort: "low", format: zodOutputFormat(GeneratedEvent) },
        system: SYSTEM,
        messages: [{ role: "user", content: `CONTEXT:\n${contextJson}\n\nORGANIZER'S DESCRIPTION:\n${prompt}${focusLine}${retry}` }],
      });
      if (response.stop_reason === "refusal" || !response.parsed_output) {
        problems = ["the response could not be parsed"];
        continue;
      }
      const draft = response.parsed_output;
      problems = checkDraft(draft, ctx.allVenues);
      if (!problems.length) return { draft, source: "ai", attempts: attempt };
    } catch (e) {
      problems = [(e as Error).message.slice(0, 200)];
    }
  }
  return { draft: templateDraft(prompt, ctx.venues.length ? ctx.venues : ctx.allVenues), source: "template", attempts: 2, problems };
}

/** Fallback when the AI is unavailable or fails twice: a sensible draft from the input. */
export function templateDraft(prompt: string, venues: Venue[]): GeneratedEvent {
  const venue = venues[0];
  const eur = venue.country !== "RO";
  const base = eur ? 30 : 119;
  const cap = venue.capacity;
  const date = new Date(Date.now() + 60 * 86_400_000);
  const genre = (["techno", "rock", "hip-hop", "indie", "jazz", "pop"] as const).find((g) => prompt.toLowerCase().includes(g)) ?? "indie";
  return {
    title: prompt.split(/[,.]/)[0].slice(0, 60) || "New event",
    description_en: `A night of ${genre} at ${venue.name}, ${venue.city}.`,
    description_ro: `O seară de ${genre} la ${venue.name}, ${venue.city}.`,
    genres: [genre],
    venue_id: venue.id,
    starts_at_local: `${date.toISOString().slice(0, 10)}T20:00`,
    currency: eur ? "EUR" : "RON",
    ticket_types: [
      { name: "Early Bird", wave: 0, price: Math.round(base * 0.75), quantity: Math.round(cap * 0.15) },
      { name: "Wave 1", wave: 1, price: base, quantity: Math.round(cap * 0.4) },
      { name: "Wave 2", wave: 2, price: Math.round(base * 1.2), quantity: Math.round(cap * 0.35) },
      { name: "VIP", wave: null, price: Math.round(base * 2.5), quantity: Math.round(cap * 0.1) },
    ],
    max_per_order: 4,
    launch: { presale_followers: true, presale_hours_before: 24, onsale_days_from_now: 7, queue_rate_per_min: 300 },
    upsells: [{ kind: "merch", name_en: "Event T-shirt", name_ro: "Tricou", price: eur ? 25 : 89 }],
    social_post: `${prompt.slice(0, 80)} — tickets soon on biletzel.`,
    why: {
      prices: "Template values (the AI was not available): standard price ladder for the city.",
      quantities: "Template split: 15% early bird, 40% / 35% waves, 10% VIP.",
      date: "Template date: two months from today, 20:00.",
      venue: `First venue that matches the city: ${venue.name} (${cap} places).`,
      launch: "Template plan: 24 h follower presale, then general sale with the queue on.",
      upsells: "Merch only (template).",
    },
  };
}
