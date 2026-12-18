/** Exposure (CTEM/EASM) identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const ScopeId = idType<"ScopeId">("sca");
export type ScopeId = ReturnType<typeof ScopeId.generate>;

export const SourceId = idType<"SourceId">("dsc");
export type SourceId = ReturnType<typeof SourceId.generate>;

export const SurfaceAssetId = idType<"SurfaceAssetId">("sfa");
export type SurfaceAssetId = ReturnType<typeof SurfaceAssetId.generate>;

export const ExposureId = idType<"ExposureId">("exp");
export type ExposureId = ReturnType<typeof ExposureId.generate>;

export const ExposureEventId = idType<"ExposureEventId">("exe");
export type ExposureEventId = ReturnType<typeof ExposureEventId.generate>;
