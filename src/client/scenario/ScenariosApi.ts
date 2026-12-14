import { ID } from "@openfront/engine-api/Schemas";
import { z } from "zod";
import {
  type ScenarioDocument,
  serializeScenarioDocument,
} from "./ScenarioDocument";
import { type ScenarioDrafts, scenarioDrafts } from "./ScenarioDrafts";

export type ScenarioApiError =
  | "unauthorized"
  | "entitlement"
  | "limit"
  | "conflict"
  | "rejected"
  | "name_not_allowed"
  | "description_not_allowed"
  | "nation_not_allowed"
  | "map_name_not_allowed"
  | "unpublished"
  | "not_found"
  | "request_failed";

export const OwnScenarioSchema = z.object({
  id: ID,
  name: z.string(),
  description: z.string(),
  createdAt: z.string(),
  documentSizeBytes: z.number().nullable(),
  documentUpdatedAt: z.string().nullable(),
});
export type OwnScenario = z.infer<typeof OwnScenarioSchema>;

const MyScenarioSchema = OwnScenarioSchema.extend({
  latestVersion: z.int().positive().nullable(),
});
export type MyScenario = z.infer<typeof MyScenarioSchema>;

export const ScenarioVersionSchema = z.object({
  version: z.int().positive(),
  hash: z.string(),
  engineCommit: z.string(),
  sizeBytes: z.number(),
  createdAt: z.string(),
  kinds: z.array(z.string()).optional(),
  hasDocument: z.boolean().optional(),
});
export type ScenarioVersion = z.infer<typeof ScenarioVersionSchema>;

const PublishedScenarioSchema = z.object({
  id: ID,
  name: z.string(),
  description: z.string(),
  createdAt: z.string(),
  latestVersion: z.int().positive(),
  publishedAt: z.string().nullable(),
  author: z.string().nullable().optional(),
  kinds: z.array(z.string()).optional(),
  mapWidth: z.int().nullable().optional(),
  mapHeight: z.int().nullable().optional(),
  nations: z.int().nullable().optional(),
  playableNations: z.int().nullable().optional(),
  players: z.int().optional(),
});
export type PublishedScenario = z.infer<typeof PublishedScenarioSchema>;

const ScenarioDetailSchema = z.object({
  id: ID,
  name: z.string(),
  description: z.string(),
  createdAt: z.string(),
  versions: z.array(ScenarioVersionSchema).min(1),
  remixedFrom: z
    .object({ id: ID, version: z.int().positive(), name: z.string() })
    .nullable()
    .optional(),
});
export type ScenarioDetail = z.infer<typeof ScenarioDetailSchema>;

export const MAX_BUNDLE_DOWNLOAD_BYTES = 90 * 1024 * 1024;
const META_KEY = "openfront_local_scenarios_meta";
const BUNDLE_PREFIX = "openfront_local_bundle_";

function getLocalMeta(): Record<string, MyScenario> {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) || "{}");
  } catch {
    return {};
  }
}

function setLocalMeta(meta: Record<string, MyScenario>) {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch (e) {
    console.warn("Failed to save local scenario metadata", e);
  }
}

function makeLocalId(): string {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let out = "";
  for (let i = 0; i < 12; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function listMyScenarios(): Promise<
  MyScenario[] | ScenarioApiError
> {
  const meta = getLocalMeta();
  return Object.values(meta).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );
}

export interface ScenarioListQuery {
  kind?: "map";
  search?: string;
  sort?: "played";
  minNations?: number;
  maxNations?: number;
  minTiles?: number;
  maxTiles?: number;
}
export async function listPublishedScenarios(
  page: number,
  _limit: number,
  query: ScenarioListQuery = {},
): Promise<PublishedScenario[] | ScenarioApiError> {
  if (page > 1) return [];
  const meta = getLocalMeta();
  const search = query.search?.trim().toLowerCase() ?? "";
  return Object.values(meta)
    .filter((s) => s.latestVersion !== null)
    .filter((s) => !search || s.name.toLowerCase().includes(search))
    .map((s) => ({
      id: s.id,
      name: s.name,
      description: s.description,
      createdAt: s.createdAt,
      latestVersion: s.latestVersion ?? 1,
      publishedAt: s.documentUpdatedAt ?? s.createdAt,
      author: "Local",
      kinds: ["scenario", "map"],
    }));
}

export async function getPublishedScenario(
  id: string,
): Promise<ScenarioDetail | ScenarioApiError> {
  const meta = getLocalMeta()[id];
  if (!meta) return "not_found";
  const ver = meta.latestVersion ?? 1;
  return {
    id: meta.id,
    name: meta.name,
    description: meta.description,
    createdAt: meta.createdAt,
    versions: [
      {
        version: ver,
        hash: "local",
        engineCommit: "local",
        sizeBytes: meta.documentSizeBytes ?? 0,
        createdAt: meta.documentUpdatedAt ?? meta.createdAt,
        kinds: ["scenario", "map"],
        hasDocument: true,
      },
    ],
  };
}

export async function downloadScenarioBundle(
  id: string,
  version: number,
): Promise<Uint8Array | ScenarioApiError | "too_large"> {
  const b64 = localStorage.getItem(`${BUNDLE_PREFIX}${id}_v${version}`);
  if (!b64) return "not_found";
  return base64ToBytes(b64);
}

export async function downloadVersionDocument(
  id: string,
  _version: number,
): Promise<ScenarioDocument | ScenarioApiError | "too_large" | null> {
  const doc = await scenarioDrafts.load(id);
  return doc ?? null;
}

export async function createScenario(
  meta: ScenarioDocument["meta"],
  _remixedFrom?: { scenarioId: string; version: number },
): Promise<OwnScenario | ScenarioApiError> {
  const id = makeLocalId();
  const now = new Date().toISOString();
  const entry: MyScenario = {
    id,
    name: meta.name || "Untitled Scenario",
    description: meta.description || "",
    createdAt: now,
    documentSizeBytes: null,
    documentUpdatedAt: now,
    latestVersion: null,
  };
  const all = getLocalMeta();
  all[id] = entry;
  setLocalMeta(all);
  return entry;
}

export async function saveScenarioDocument(
  id: string,
  doc: ScenarioDocument,
): Promise<OwnScenario | ScenarioApiError> {
  await scenarioDrafts.save(id, doc);
  const all = getLocalMeta();
  const now = new Date().toISOString();
  const existing = all[id] ?? {
    id,
    name: doc.meta.name,
    description: doc.meta.description,
    createdAt: now,
    documentSizeBytes: null,
    documentUpdatedAt: now,
    latestVersion: null,
  };
  const updated: MyScenario = {
    ...existing,
    name: doc.meta.name,
    description: doc.meta.description,
    documentUpdatedAt: now,
    documentSizeBytes: JSON.stringify(serializeScenarioDocument(doc)).length,
  };
  all[id] = updated;
  setLocalMeta(all);
  return updated;
}

export async function loadScenarioDocument(
  id: string,
): Promise<ScenarioDocument | ScenarioApiError | null> {
  const doc = await scenarioDrafts.load(id);
  return doc ?? null;
}

export async function createScenarioDraft(
  doc: ScenarioDocument,
): Promise<OwnScenario | ScenarioApiError> {
  const created = await createScenario(doc.meta);
  if (typeof created === "string") return created;
  return await saveScenarioDocument(created.id, doc);
}

export async function publishScenarioVersion(
  id: string,
  bundle: Uint8Array,
): Promise<ScenarioVersion | ScenarioApiError> {
  const all = getLocalMeta();
  const existing = all[id];
  if (!existing) return "not_found";
  const nextVer = (existing.latestVersion ?? 0) + 1;
  try {
    localStorage.setItem(
      `${BUNDLE_PREFIX}${id}_v${nextVer}`,
      bytesToBase64(bundle),
    );
  } catch (e) {
    console.warn("Bundle too large for localStorage", e);
    return "limit";
  }
  const now = new Date().toISOString();
  all[id] = {
    ...existing,
    latestVersion: nextVer,
    documentUpdatedAt: now,
  };
  setLocalMeta(all);
  return {
    version: nextVer,
    hash: "local",
    engineCommit: "local",
    sizeBytes: bundle.byteLength,
    createdAt: now,
    kinds: ["scenario", "map"],
    hasDocument: true,
  };
}

export async function uploadVersionDocument(
  id: string,
  version: number,
  doc: ScenarioDocument,
): Promise<ScenarioVersion | ScenarioApiError> {
  await saveScenarioDocument(id, doc);
  return {
    version,
    hash: "local",
    engineCommit: "local",
    sizeBytes: 0,
    createdAt: new Date().toISOString(),
    kinds: ["scenario", "map"],
    hasDocument: true,
  };
}

export const SCENARIO_REPORT_REASONS = [
  "inappropriate_name",
  "inappropriate_content",
  "spam",
  "copyright",
] as const;
export type ScenarioReportReason = (typeof SCENARIO_REPORT_REASONS)[number];

export async function reportScenario(
  _id: string,
  _reason: ScenarioReportReason,
  _version?: number,
): Promise<true | "own_scenario" | ScenarioApiError> {
  return true;
}

export async function moveDraftToAccount(
  id: string,
  drafts: ScenarioDrafts = scenarioDrafts,
): Promise<OwnScenario | ScenarioApiError> {
  const doc = await drafts.load(id);
  if (doc === undefined) return "not_found";
  return await createScenarioDraft(doc);
}

const SAVE_DELAY_MS = 3000;

export class ScenarioSaver {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running: Promise<ScenarioApiError | null> | null = null;
  private dirty = false;
  error: ScenarioApiError | null = null;

  constructor(
    private readonly id: string,
    private readonly doc: () => ScenarioDocument | null,
    private readonly onChange: () => void,
    private readonly save: typeof saveScenarioDocument = saveScenarioDocument,
    private readonly delayMs = SAVE_DELAY_MS,
  ) {}

  pending(): boolean {
    return this.dirty || this.running !== null;
  }

  changed(): void {
    this.dirty = true;
    this.timer ??= setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, this.delayMs);
    this.onChange();
  }

  async flush(): Promise<ScenarioApiError | null> {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    while (this.running !== null) await this.running;
    if (!this.dirty) return this.error;
    const doc = this.doc();
    if (doc === null) return null;
    this.dirty = false;
    this.error = null;
    const run = this.save(this.id, doc).then(
      (r) => (typeof r === "string" ? r : null),
      (err: unknown): ScenarioApiError => {
        console.error("scenario editor: saving the draft failed:", err);
        return "request_failed";
      },
    );
    this.running = run;
    this.onChange();
    const error = await run;
    this.running = null;
    this.error = error;
    if (error !== null) this.dirty = true;
    this.onChange();
    return error;
  }
}
