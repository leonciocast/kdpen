import { z } from "zod";
import { aiRoute } from "@/lib/ai/books/http";
import { askCeilingUsd, askJson } from "@/lib/ai/books/router";
import { borrowedName } from "@/lib/ai/books/sanitize";
import { AiError } from "@/lib/ai/bedrock";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const CoverCopyRequest = z.object({
  runId: z.string().uuid().optional(),
  regenerate: z.boolean().optional(),
  tool: z.enum(["word-search", "crossword", "sudoku", "mystery"]),
  title: z.string().trim().min(1).max(180),
  subtitle: z.string().trim().max(240).default(""),
  themes: z.array(z.string().trim().max(80)).max(15).default([]),
  puzzleCount: z.number().int().min(1).max(20000).default(50),
  largePrint: z.boolean().default(true),
  bookLanguage: z.enum(["en", "es"]).default("en"),
});

const CoverCopyDraft = z.object({
  kicker: z.string().trim().max(90).default(""),
  backHeadline: z.string().trim().max(180).default(""),
  backBlurb: z.string().trim().max(460).default(""),
  backBullets: z.array(z.string().trim().max(140)).min(3).max(5),
  artSubject: z.string().trim().max(220).default(""),
});

export const POST = aiRoute({
  op: "cover-copy",
  single: () => true,
  schema: CoverCopyRequest,
  ceiling: (models) => askCeilingUsd(models, "text", 1800, 900, 1),
  timeoutMs: 90_000,
  run: async ({ models, spend, body, signal }) => {
    const joined = `${body.title} ${body.subtitle} ${body.themes.join(" ")}`;
    if (borrowedName(joined)) {
      throw new AiError("Please remove trademarked brand or character names before generating cover copy.", "bad-output");
    }
    const langName = body.bookLanguage === "es" ? "natural, idiomatic Spanish" : "natural, idiomatic US English";
    const system = `You write warm, honest, high-converting Amazon KDP paperback cover copy for printed puzzle books. Never mention trademarks, celebrities, health/medical cures, or Amazon rankings. Write every string except artSubject in ${langName} (keep artSubject in concise English visual keywords without any text/words).`;
    const prompt = [
      `Puzzle type: ${body.tool}`,
      `Book title: ${body.title}`,
      body.subtitle ? `Subtitle: ${body.subtitle}` : "",
      body.themes.length ? `Themes inside: ${body.themes.join(", ")}` : "",
      `Puzzle count: ${body.puzzleCount} (with complete solutions at the back)`,
      `Format: ${body.largePrint ? "Large print, easy on the eyes" : "Crisp standard print"}`,
      `Write:`,
      `- kicker: short uppercase front-cover edition ribbon (3–6 words, max 46 chars)`,
      `- backHeadline: inviting back-cover hook headline (8–15 words, max 110 chars)`,
      `- backBlurb: 2 warm sentences describing why solving this book feels relaxing and rewarding (max 280 chars)`,
      `- backBullets: 4 concise shopper benefit bullets (no leading bullet symbol, max 78 chars each)`,
      `- artSubject: concise English illustration scene for the front cover artwork (no text or letters)`,
    ]
      .filter(Boolean)
      .join("\n");

    const { value } = await askJson(models, spend, {
      job: "text",
      system,
      prompt,
      tool: { name: "cover_copy", description: "Return front kicker, back-cover copy, and illustration prompt." },
      schema: CoverCopyDraft,
      maxTokens: 900,
      reasks: 1,
      signal,
    });

    return { copy: value };
  },
});
