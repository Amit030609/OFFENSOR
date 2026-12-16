/** Sovereign identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const ProcessingRecordId = idType<"ProcessingRecordId">("dpr");
export type ProcessingRecordId = ReturnType<typeof ProcessingRecordId.generate>;

export const SubprocessorId = idType<"SubprocessorId">("sbp");
export type SubprocessorId = ReturnType<typeof SubprocessorId.generate>;
