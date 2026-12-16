/** Labs-specific identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const AdvisoryId = idType<"AdvisoryId">("lab");
export type AdvisoryId = ReturnType<typeof AdvisoryId.generate>;
