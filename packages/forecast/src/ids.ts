/** Forecast-specific identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

/** A generated forecast record (immutable, auditable). */
export const ForecastId = idType<"ForecastId">("fct");
export type ForecastId = ReturnType<typeof ForecastId.generate>;
