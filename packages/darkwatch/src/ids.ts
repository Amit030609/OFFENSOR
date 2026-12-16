/** DarkWatch identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const MonitorId = idType<"MonitorId">("dwm");
export type MonitorId = ReturnType<typeof MonitorId.generate>;

export const ProviderStateId = idType<"ProviderStateId">("dwp");
export type ProviderStateId = ReturnType<typeof ProviderStateId.generate>;

export const IntelId = idType<"IntelId">("dwi");
export type IntelId = ReturnType<typeof IntelId.generate>;

export const CaseId = idType<"CaseId">("dwc");
export type CaseId = ReturnType<typeof CaseId.generate>;

export const CaseEventId = idType<"CaseEventId">("dwe");
export type CaseEventId = ReturnType<typeof CaseEventId.generate>;
