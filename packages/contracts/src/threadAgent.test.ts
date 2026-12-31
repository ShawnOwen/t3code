import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import {
  StoredThreadAgent,
  ThreadAgentMain,
  legacyThreadAgentTitle,
  threadAgentTitle,
} from "./threadAgent.ts";

const writeProfile = {
  kind: "main" as const,
  id: "release-desk",
  name: "Release Desk",
  type: "merger" as const,
  purpose: "Ships releases",
  instructions: "Never skip the changelog.",
  accepts: "Release requests",
  returns: "A version and its notes",
  projectIds: [],
  routes: [],
};

const decodeWrite = Schema.decodeUnknownEffect(ThreadAgentMain);
const decodeStored = Schema.decodeUnknownEffect(StoredThreadAgent);

it.effect("requires a type on write and keeps PR 26 fields", () =>
  Effect.gen(function* () {
    const decoded = yield* decodeWrite(writeProfile);
    assert.strictEqual(decoded.type, "merger");
    assert.strictEqual(decoded.id, "release-desk");
    const missingType = yield* Effect.exit(decodeWrite({ ...writeProfile, type: undefined }));
    assert.strictEqual(missingType._tag, "Failure");
  }),
);

it.effect("keeps a PR 26 stored agent that has no type or repos", () =>
  Effect.gen(function* () {
    const { type: _type, ...legacy } = writeProfile;
    const decoded = yield* decodeStored(legacy);
    assert.strictEqual(decoded?.kind, "main");
    if (decoded?.kind !== "main") return;
    assert.strictEqual(decoded.type, undefined);
    assert.deepStrictEqual(decoded.repos ?? [], []);
  }),
);

it.effect("drops an unknown stored type without dropping the agent", () =>
  Effect.gen(function* () {
    const decoded = yield* decodeStored({ ...writeProfile, type: "prime" });
    assert.strictEqual(decoded?.kind, "main");
    if (decoded?.kind !== "main") return;
    assert.strictEqual(decoded.type, "prime");
  }),
);

it("titles a saved agent with the persona and keeps the legacy AGENT_ form", () => {
  assert.strictEqual(threadAgentTitle(writeProfile), "Release Desk");
  assert.strictEqual(legacyThreadAgentTitle(writeProfile), "AGENT_RELEASE_DESK");
});
