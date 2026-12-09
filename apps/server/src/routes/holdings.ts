import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { HttpError, type ServerEnv, body, json, rateLimit } from '../http';

/**
 * Holdings screenshot reader. The client sends one downscaled image of a broker's positions page; the model
 * transcribes the table into structured rows. Nothing is stored server-side — the browser shows the rows for
 * review and builds the portfolio itself (`holdingsToTransactions` in @meridian/portfolio).
 */
export const holdingsBody = z.object({
  /** base64 image data, no data: prefix */
  image: z.string().min(100),
  mediaType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
});

const num = z.number().nullable();
export const extractedHoldings = z.object({
  broker: z.string().nullable(),
  asOf: z.string().nullable(),
  cash: num,
  holdings: z.array(
    z.object({
      symbol: z.string(),
      name: z.string().nullable(),
      qty: z.number(),
      avgCost: num,
      costBasis: num,
      price: num,
      marketValue: num,
      buyDate: z.string().nullable(),
    }),
  ),
  notes: z.string().nullable(),
});
export type ExtractedHoldings = z.infer<typeof extractedHoldings>;

const nullable = (type: 'number' | 'string', description: string) => ({ type: [type, 'null'], description });
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['broker', 'asOf', 'cash', 'holdings', 'notes'],
  properties: {
    broker: nullable('string', 'Broker or app name if visible'),
    asOf: nullable('string', 'Date the snapshot is as of, YYYY-MM-DD, only if shown'),
    cash: nullable('number', 'Cash / money-market sweep balance if shown as a separate line'),
    holdings: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['symbol', 'name', 'qty', 'avgCost', 'costBasis', 'price', 'marketValue', 'buyDate'],
        properties: {
          symbol: { type: 'string', description: 'Ticker symbol exactly as shown, e.g. AAPL, BRK.B, BTC' },
          name: nullable('string', 'Security name if shown'),
          qty: { type: 'number', description: 'Number of shares / units held' },
          avgCost: nullable('number', 'Average cost per share, if shown'),
          costBasis: nullable('number', 'Total cost basis for the position, if shown'),
          price: nullable('number', 'Current / last price per share, if shown'),
          marketValue: nullable('number', 'Current market value of the position, if shown'),
          buyDate: nullable('string', 'Purchase / acquired date as YYYY-MM-DD, only if shown'),
        },
      },
    },
    notes: nullable('string', 'Anything unreadable, cut off or ambiguous'),
  },
} as const;

const SYSTEM = `You transcribe screenshots of brokerage holdings / positions pages into structured data for a portfolio tracker.

Rules:
- Transcribe only what is visible. Never guess or compute a value that is not on screen; use null for anything not shown. Do not derive avgCost from gain/loss figures.
- One entry per position row. Skip totals, subtotals, headers and pending orders. A cash or money-market sweep line goes in "cash", not in holdings.
- Numbers are plain decimals: strip currency symbols, thousands separators and percent signs; parentheses mean negative.
- Options, if present, use the option symbol or description as shown in "symbol".
- Dates as YYYY-MM-DD; if a date's day/month order is ambiguous, leave it null.
- If the image is not a holdings list, return an empty holdings array and say so in notes.`;

/** POST /api/holdings/extract — JSON rows read from a holdings screenshot. */
export async function holdingsExtractRoute(req: Request, env: ServerEnv): Promise<Response> {
  rateLimit(req, 'holdings', 6);
  // Vercel caps request bodies at 4.5 MB; the client downscales before sending
  const r = await body(req, holdingsBody, 4_400_000);
  if (!env.ANTHROPIC_API_KEY)
    throw new HttpError(503, 'Reading screenshots needs ANTHROPIC_API_KEY on the server. Add holdings by hand or import a broker CSV instead.');

  const model = env.ANTHROPIC_MODEL || 'claude-opus-5-5';
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 120_000 });
  let msg: Anthropic.Beta.BetaMessage;
  try {
    msg = await client.beta.messages.create({
      model,
      max_tokens: 16000,
      system: SYSTEM,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      // Server-side refusal fallback: a policy decline is retried on the server-defined fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: r.mediaType, data: r.image } },
            { type: 'text', text: 'Transcribe the holdings in this screenshot.' },
          ],
        },
      ],
    });
  } catch (e) {
    if (e instanceof Anthropic.BadRequestError) throw new HttpError(400, 'The image could not be read — try a PNG or JPEG screenshot.');
    if (e instanceof Anthropic.RateLimitError) throw new HttpError(429, 'The model is busy — try again in a minute.');
    if (e instanceof Anthropic.APIError) throw new HttpError(502, `Screenshot reader unavailable (${e.status ?? 'network'})`);
    throw e;
  }
  if (msg.stop_reason === 'refusal') throw new HttpError(422, 'The model declined to read this image.');
  if (msg.stop_reason === 'max_tokens') throw new HttpError(422, 'Too many rows to read in one screenshot — crop it into smaller parts.');
  const text = msg.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('');
  let parsed: ExtractedHoldings;
  try {
    parsed = extractedHoldings.parse(JSON.parse(text));
  } catch {
    throw new HttpError(502, 'The screenshot reader returned an unexpected answer — try again.');
  }
  return json({ ...parsed, model: msg.model });
}
