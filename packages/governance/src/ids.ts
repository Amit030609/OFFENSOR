import { idType } from "@offensor/platform-core";

export const RetentionPolicyId = idType<"RetentionPolicyId">("rtp");
export type RetentionPolicyId = ReturnType<typeof RetentionPolicyId.generate>;

export const ErasureId = idType<"ErasureId">("ers");
export type ErasureId = ReturnType<typeof ErasureId.generate>;
