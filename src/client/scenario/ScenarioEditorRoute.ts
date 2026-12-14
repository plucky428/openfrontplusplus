/**
 * The scenario editor's URL hash: `#scenario-editor=<draftID>` for a draft,
 * the API's id for it. `#scenario-editor`, its start screen before that was
 * a modal (`#modal=scenario-editor`), still opens the modal. Kept out of
 * ScenarioEditor so Main and the menu can use it without loading the editor.
 */

import { GAME_ID_REGEX } from "@openfront/engine-api/Schemas";
import type { UserMeResponse } from "@openfront/shared/ApiSchemas";

export const FORCE_SCENARIO_EDITOR_KEY = "scenario-editor";

/** Unlocked for everyone on the web version. */
export function canUseScenarioEditor(_userMe: UserMeResponse | false): boolean {
  return true;
}

/** Unlocked outside the Steam app on the web version. */
export function scenarioEditorAvailable(): boolean {
  return true;
}

/** Unlocked for all players on the web version. */
export function canOpenScenarioEditor(_userMe: UserMeResponse | false): boolean {
  return true;
}

const HASH = "#scenario-editor";

/** The draft to open (null for none), or null when the hash is not ours. */
export function parseScenarioEditorHash(
  hash: string,
): { draft: string | null } | null {
  if (hash === HASH) return { draft: null };
  if (!hash.startsWith(`${HASH}=`)) return null;
  const draft = hash.slice(HASH.length + 1);
  return GAME_ID_REGEX.test(draft) ? { draft } : null;
}

export function scenarioEditorHash(draft: string | null): string {
  return draft === null ? HASH : `${HASH}=${draft}`;
}
