/** Command Centre identifier types, built on the shared ULID id factory. */
import { idType } from "@offensor/platform-core";

export const NotificationId = idType<"NotificationId">("cnt");
export type NotificationId = ReturnType<typeof NotificationId.generate>;

export const RemediationId = idType<"RemediationId">("rem");
export type RemediationId = ReturnType<typeof RemediationId.generate>;

export const RemediationEventId = idType<"RemediationEventId">("rev");
export type RemediationEventId = ReturnType<typeof RemediationEventId.generate>;
