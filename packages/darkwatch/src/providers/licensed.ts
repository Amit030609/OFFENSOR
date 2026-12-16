/**
 * The production boundary for a real, licensed intelligence provider.
 *
 * Each candidate provider from the directive's evaluation list is registered
 * here as a descriptor with a working adapter — but, because no commercial
 * credentials or API agreement exist in this environment, the adapter is
 * honestly `not_connected`: health reports it, and search REFUSES rather than
 * invent data. When a real integration is built (credentials + signed terms +
 * the provider's actual API calls + tests), its `search` is implemented in
 * place of this boundary. This satisfies "build the production boundary and
 * mark awaiting credentials, never operational" and "no fake intelligence".
 */
import {
  type DarkWebIntelProvider, type ProviderDescriptor, type ProviderConnection,
  type HealthResult, type SearchResult, type ProviderQuery, ProviderNotConnectedError,
} from "./sdk.js";

export function licensedProvider(descriptor: ProviderDescriptor): DarkWebIntelProvider {
  return {
    descriptor: () => descriptor,
    async health(conn: ProviderConnection): Promise<HealthResult> {
      if (conn.status === "connected") {
        // A real integration would probe the provider API here.
        return { status: "degraded", note: "Marked connected, but no live adapter is wired yet." };
      }
      return { status: "not_connected", note: "Awaiting licensed credentials and a commercial API agreement." };
    },
    async search(_conn: ProviderConnection, _query: ProviderQuery): Promise<SearchResult> {
      // Never fabricate intelligence. Until the real API integration exists,
      // collection from this provider is refused.
      throw new ProviderNotConnectedError(descriptor.key);
    },
  };
}
