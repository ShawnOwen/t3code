import type { ThreadAgentMain, ThreadAgentType } from "@t3tools/contracts";

export type ThreadAgentDialogProfile = Omit<ThreadAgentMain, "type"> & {
  readonly type?: ThreadAgentType | string | undefined;
};

export type ThreadAgentDialogProfileState =
  | { readonly status: "loading" }
  | { readonly status: "missing" }
  | { readonly status: "ready"; readonly profile: ThreadAgentDialogProfile | null };

/**
 * A requested profile with no detail yet is still loading. A loaded thread whose
 * agent is missing or not a main is not a profile, and must not stay on the loading copy.
 */
export function resolveThreadAgentDialogProfile(input: {
  readonly profileRequested: boolean;
  readonly detailLoaded: boolean;
  readonly agent:
    | ThreadAgentDialogProfile
    | { readonly kind: "child"; readonly id: string }
    | null
    | undefined;
}): ThreadAgentDialogProfileState {
  if (!input.profileRequested) return { status: "ready", profile: null };
  if (!input.detailLoaded) return { status: "loading" };
  if (input.agent?.kind !== "main") return { status: "missing" };
  return { status: "ready", profile: input.agent };
}
