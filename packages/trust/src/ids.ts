/** Trust Centre identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const RiskAcceptanceId = idType<"RiskAcceptanceId">("rka");
export type RiskAcceptanceId = ReturnType<typeof RiskAcceptanceId.generate>;

export const AssuranceDocId = idType<"AssuranceDocId">("asr");
export type AssuranceDocId = ReturnType<typeof AssuranceDocId.generate>;
