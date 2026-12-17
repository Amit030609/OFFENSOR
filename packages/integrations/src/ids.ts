/** Integration-framework identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const ConnectionId = idType<"ConnectionId">("icn");
export type ConnectionId = ReturnType<typeof ConnectionId.generate>;

export const IntegrationJobId = idType<"IntegrationJobId">("ijb");
export type IntegrationJobId = ReturnType<typeof IntegrationJobId.generate>;

export const JobEventId = idType<"JobEventId">("iev");
export type JobEventId = ReturnType<typeof JobEventId.generate>;

export const IntegrationFindingId = idType<"IntegrationFindingId">("ifd");
export type IntegrationFindingId = ReturnType<typeof IntegrationFindingId.generate>;
