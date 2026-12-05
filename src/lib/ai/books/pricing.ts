/**
 * Model ids and list prices for "Create with AI" (server-only).
 *
 * Prices are Amazon Bedrock on-demand list prices, US East, checked Dec 5, 2026 on
 * https://aws.amazon.com/bedrock/pricing/ (Sonnet 5.5, Stability) and the Haiku 5.5 model card / AWS
 * price list mirrors (Haiku 5.5). They only feed the cost meter; AWS bills the real amount. Each one can
 * be overridden with an env var so a price change never needs a code change.
 */

export interface TokenPrice {
  /** USD per 1M input tokens. */
  input: number;
  /** USD per 1M output tokens (includes thinking tokens). */
  output: number;
}

/** Verified on the Bedrock model cards: Global cross-Region inference profiles, called from us-east-1. */
export const DEFAULT_TEXT_MODEL = "global.anthropic.claude-haiku-5-5";
export const DEFAULT_CHECK_MODEL = "global.anthropic.claude-sonnet-5-5";
export const DEFAULT_TEXT_REGION = "us-east-1";

/** Stability on Bedrock is In-Region only, in us-west-2 (Bedrock "Supported foundation models"). */
export const IMAGE_MODELS = {
  "coloring-page": "stability.stable-image-core-v1:1",
  cover: "stability.sd3-5-large-v1:0",
  "cover-premium": "stability.stable-image-ultra-v1:1",
} as const;
export type ImageKind = keyof typeof IMAGE_MODELS;
export const DEFAULT_IMAGE_REGION = "us-west-2";

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v != null && v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : d;
};

/** Known list prices by model id (without the routing prefix). Global profiles; US-only profiles cost 10% more. */
const BASE: Record<string, TokenPrice> = {
  "anthropic.claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "anthropic.claude-sonnet-5-5": { input: 2, output: 10 },
  "anthropic.claude-opus-5-5": { input: 4, output: 20 },
};
/** Unknown models are metered at Sonnet-level prices or above, so a typo never under-counts. */
const FALLBACK: TokenPrice = { input: 4, output: 20 };

export function tokenPrice(modelId: string, env: NodeJS.ProcessEnv = process.env): TokenPrice {
  const role = modelId === textModel(env) ? "TEXT" : modelId === checkModel(env) ? "CHECK" : "";
  const [prefix, ...rest] = modelId.split(".");
  const geo = ["us", "eu", "jp", "au", "ca", "apac"].includes(prefix);
  const base = BASE[prefix === "global" || geo ? rest.join(".") : modelId] ?? FALLBACK;
  const k = geo ? 1.1 : 1;
  return {
    input: num(role ? env[`AI_${role}_PRICE_IN`] : undefined, base.input * k),
    output: num(role ? env[`AI_${role}_PRICE_OUT`] : undefined, base.output * k),
  };
}

/** USD per generated image (Stability on Bedrock, list price). */
export const IMAGE_PRICE: Record<ImageKind, number> = { "coloring-page": 0.04, cover: 0.08, "cover-premium": 0.14 };
export const imagePrice = (kind: ImageKind, env: NodeJS.ProcessEnv = process.env) => num(env[`AI_IMAGE_PRICE_${kind.replace("-", "_").toUpperCase()}`], IMAGE_PRICE[kind]);

export const textModel = (env: NodeJS.ProcessEnv = process.env) => env.AI_TEXT_MODEL_ID?.trim() || DEFAULT_TEXT_MODEL;
export const checkModel = (env: NodeJS.ProcessEnv = process.env) => env.AI_CHECK_MODEL_ID?.trim() || DEFAULT_CHECK_MODEL;

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}
export const costOfTokens = (modelId: string, u: Usage, env: NodeJS.ProcessEnv = process.env) => {
  const p = tokenPrice(modelId, env);
  return (u.inputTokens * p.input + u.outputTokens * p.output) / 1e6;
};

/** Haiku 5.5 bills prompts over 100k tokens at 5x; every prompt here stays far below. Rough token count: 1 per 3 chars. */
export const MAX_PROMPT_CHARS = 60_000;
export const approxTokens = (text: string) => Math.ceil(text.length / 3);
