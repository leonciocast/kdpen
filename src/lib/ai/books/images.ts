/**
 * Image generation for Create with AI (server-only), Stability AI on Amazon Bedrock.
 *
 * Model ids are from the Bedrock "Supported foundation models" table (Dec 5, 2026); Stability
 * text-to-image models are In-Region only in us-west-2. Not yet called from Booktol's account, so the
 * real client stays behind AI_IMAGES_ENABLED=1 (and BEDROCK_DISABLED=0). Otherwise the stub answers:
 * no picture, but the cost meter is still charged at list price so caps are exercised end to end.
 */
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";
import { AiError } from "../bedrock";
import { DEFAULT_IMAGE_REGION, IMAGE_MODELS, imagePrice, type ImageKind } from "./pricing";

export interface ImageRequest {
  kind: ImageKind;
  prompt: string;
  negativePrompt?: string;
  aspect?: "1:1" | "2:3" | "4:5";
  seed?: number;
}
export interface ImageResult {
  /** PNG bytes, base64. Empty from the stub. */
  pngBase64: string;
  modelId: string;
  costUsd: number;
  stub: boolean;
}
export interface ImageClient {
  generate(req: ImageRequest, signal?: AbortSignal): Promise<ImageResult>;
}

/** Anything with InvokeModel's `send` (the real client or a test double). */
export interface InvokeSender {
  send(cmd: InvokeModelCommand, opts?: { abortSignal?: AbortSignal }): Promise<{ body?: Uint8Array }>;
}

export const imagesEnabled = (env: NodeJS.ProcessEnv = process.env) => (env.AI_IMAGES_ENABLED ?? "").trim() === "1" && (env.BEDROCK_DISABLED ?? "1").trim() === "0";
export const imageModel = (kind: ImageKind, env: NodeJS.ProcessEnv = process.env) => env[`AI_IMAGE_MODEL_${kind.replace("-", "_").toUpperCase()}`]?.trim() || IMAGE_MODELS[kind];

export function stubImages(env: NodeJS.ProcessEnv = process.env): ImageClient {
  return {
    async generate(req) {
      return { pngBase64: "", modelId: imageModel(req.kind, env), costUsd: imagePrice(req.kind, env), stub: true };
    },
  };
}

export function bedrockImages(env: NodeJS.ProcessEnv = process.env, client?: InvokeSender): ImageClient {
  const c: InvokeSender = client ?? (new BedrockRuntimeClient({ region: env.AI_IMAGE_REGION?.trim() || DEFAULT_IMAGE_REGION, maxAttempts: 2 }) as unknown as InvokeSender);
  return {
    async generate(req, signal) {
      const modelId = imageModel(req.kind, env);
      const body = {
        prompt: req.prompt,
        ...(req.negativePrompt ? { negative_prompt: req.negativePrompt } : {}),
        aspect_ratio: req.aspect ?? "1:1",
        output_format: "png",
        ...(req.seed != null ? { seed: req.seed } : {}),
      };
      let out: { body?: Uint8Array };
      try {
        out = await c.send(new InvokeModelCommand({ modelId, contentType: "application/json", accept: "application/json", body: JSON.stringify(body) }), { abortSignal: signal ?? AbortSignal.timeout(90_000) });
      } catch (e) {
        const msg = `${(e as Error)?.name ?? ""} ${(e as Error)?.message ?? ""}`;
        if (/AccessDenied|not authorized|ResourceNotFound|model identifier|UnrecognizedClient|security token|credentials/i.test(msg)) throw new AiError("AI pictures aren't set up on this server yet.", "config");
        if (/Throttling|TooManyRequests/i.test(msg)) throw new AiError("The picture service is busy. Please try again in a minute.", "throttled");
        throw new AiError("The picture couldn't be made right now. Please try again.", "upstream");
      }
      let parsed: { images?: string[]; finish_reasons?: (string | null)[] } = {};
      try {
        parsed = JSON.parse(new TextDecoder().decode(out.body ?? new Uint8Array()));
      } catch {
        /* handled below */
      }
      const img = parsed.images?.[0];
      const reason = parsed.finish_reasons?.[0];
      if (reason) throw new AiError("That picture idea was filtered. Please try a different subject.", "bad-output");
      if (!img) throw new AiError("The picture couldn't be made right now. Please try again.", "upstream");
      return { pngBase64: img, modelId, costUsd: imagePrice(req.kind, env), stub: false };
    },
  };
}

export const imagesFor = (env: NodeJS.ProcessEnv = process.env): ImageClient => (imagesEnabled(env) ? bedrockImages(env) : stubImages(env));

/** Prompt text for each kind. Code, not the model, sets the style rules. */
export function imagePrompt(kind: ImageKind, subject: string, audience: string): { prompt: string; negativePrompt: string; aspect: ImageRequest["aspect"] } {
  if (kind === "coloring-page") {
    return {
      prompt: `Black and white coloring book page for ${audience}: ${subject}. Clean bold black outlines on pure white, no shading, no gray, no color, no text, large open areas to color, centered, full page.`,
      negativePrompt: "color, shading, grayscale, gradient, text, letters, watermark, signature, photo, blurry",
      aspect: "4:5",
    };
  }
  return {
    prompt: `Book cover artwork for an activity book for ${audience}: ${subject}. Bright, friendly, uncluttered illustration with space at the top for a title. No text, no letters.`,
    negativePrompt: "text, letters, words, watermark, signature, logo, blurry, distorted",
    aspect: "2:3",
  };
}
