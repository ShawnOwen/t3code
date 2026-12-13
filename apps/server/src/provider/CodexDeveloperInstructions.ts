import type { V2TurnStartParams__AdditionalContextEntry } from "effect-codex-app-server/schema";
import { buildRuntimeInstructions } from "@t3tools/provider-core/server/runtimeInstructions";

import {
  T3_CODE_BROWSER_TOOL_INSTRUCTIONS,
  T3_CODE_DEVICE_TOOL_INSTRUCTIONS,
  T3_CODE_ORCHESTRATION_SECTIONS,
} from "@t3tools/provider-core/server/orchestrationInstructions";

/** Codex silently truncates additionalContext values over 1,000 tokens, counted as UTF-8 bytes / 4. */
export const CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES = 4_000;

/**
 * Splits text Codex would otherwise cut off across numbered entries, breaking at line ends where it
 * can. Codex emits entries in key order.
 */
export function codexContextEntries(
  key: string,
  text: string,
): Record<string, V2TurnStartParams__AdditionalContextEntry> {
  const encoder = new TextEncoder();
  const chunks: Array<string> = [];
  let chunk = "";
  let bytes = 0;
  const flush = () => {
    if (chunk !== "") chunks.push(chunk);
    chunk = "";
    bytes = 0;
  };
  for (const line of text.split(/(?<=\n)/)) {
    const lineBytes = encoder.encode(line).length;
    if (bytes + lineBytes > CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES) flush();
    if (lineBytes <= CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES) {
      chunk += line;
      bytes += lineBytes;
      continue;
    }
    for (const character of line) {
      const size = encoder.encode(character).length;
      if (bytes + size > CODEX_ADDITIONAL_CONTEXT_VALUE_MAX_BYTES) flush();
      chunk += character;
      bytes += size;
    }
  }
  flush();
  return Object.fromEntries(
    chunks.map((value, index) => [
      `${key}_${String(index + 1).padStart(2, "0")}`,
      { kind: "application" as const, value },
    ]),
  );
}

export interface T3CodeToolAvailability {
  readonly browser: boolean;
  readonly device: boolean;
}

const normalizeAvailability = (
  availability: boolean | T3CodeToolAvailability,
): T3CodeToolAvailability =>
  typeof availability === "boolean" ? { browser: availability, device: false } : availability;

/** Instructions for unavailable tools would steer the model away from its remaining automation. */
const toolInstructions = (availability: boolean | T3CodeToolAvailability): string => {
  const tools = normalizeAvailability(availability);
  return [
    tools.browser ? T3_CODE_BROWSER_TOOL_INSTRUCTIONS : "",
    tools.device ? T3_CODE_DEVICE_TOOL_INSTRUCTIONS : "",
  ]
    .filter(Boolean)
    .join("\n\n");
};

export interface CodexRuntimeInfo {
  readonly model: string;
  readonly modelName?: string | undefined;
  readonly reasoningEffort?: string | undefined;
}

/** Keep this outside collaboration mode; model-catalog mode text overrides client developer_instructions. */
export function buildCodexAdditionalContext(
  runtime: CodexRuntimeInfo,
  toolsAvailable: boolean | T3CodeToolAvailability = true,
): Record<string, V2TurnStartParams__AdditionalContextEntry> {
  const tools = toolInstructions(toolsAvailable);
  // Split values to fit per-entry caps; number keys because Codex emits them in key order.
  return {
    ...Object.fromEntries(
      T3_CODE_ORCHESTRATION_SECTIONS.map((section, index) => [
        `t3_code_orchestration_${String(index + 1).padStart(2, "0")}`,
        { kind: "application" as const, value: section },
      ]),
    ),
    t3_code_runtime: {
      kind: "application",
      value: buildRuntimeInstructions({ harness: "Codex", ...runtime }),
    },
    ...(tools ? { t3_code_tools: { kind: "application", value: tools } } : {}),
  };
}
