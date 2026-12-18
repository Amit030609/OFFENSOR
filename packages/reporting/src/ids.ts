import { idType } from "@offensor/platform-core";

export const ReportRunId = idType<"ReportRunId">("rpt");
export type ReportRunId = ReturnType<typeof ReportRunId.generate>;
