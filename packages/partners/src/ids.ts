/** Partners identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const PartnerLinkId = idType<"PartnerLinkId">("pl");
export type PartnerLinkId = ReturnType<typeof PartnerLinkId.generate>;

export const DelegationId = idType<"DelegationId">("dlg");
export type DelegationId = ReturnType<typeof DelegationId.generate>;
