import type { ThreadAgent, ThreadAgentMain } from "@t3tools/contracts";

export type ThreadAgentDialogProfileState =
  | { readonly status: "loading" }
  | { readonly status: "missing" }
  | { readonly status: "ready"; readonly profile: ThreadAgentMain | null };

/**
 * A requested profile with no detail yet is still loading. A loaded thread whose
 * agent is missing or not a main is not a profile, and must not stay on the loading copy.
 */
export function resolveThreadAgentDialogProfile(input: {
  readonly profileRequested: boolean;
  readonly detailLoaded: boolean;
  readonly agent: ThreadAgent | null | undefined;
}): ThreadAgentDialogProfileState {
  if (!input.profileRequested) return { status: "ready", profile: null };
  if (!input.detailLoaded) return { status: "loading" };
  if (input.agent?.kind !== "main") return { status: "missing" };
  return { status: "ready", profile: input.agent };
}
