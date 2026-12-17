/** AI threat-intelligence identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const ModelProviderId = idType<"ModelProviderId">("imp");
export type ModelProviderId = ReturnType<typeof ModelProviderId.generate>;

export const BriefId = idType<"BriefId">("ibr");
export type BriefId = ReturnType<typeof BriefId.generate>;
