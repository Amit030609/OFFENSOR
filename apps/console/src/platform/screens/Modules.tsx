import { PageHead, Card, Badge, Loading, ErrorNote } from "../../components/ui.js";
import { useAsync } from "../../hooks.js";
import { platformApi } from "../platformClient.js";

export function PlatformModules() {
  const mods = useAsync(() => platformApi.modules(), []);
  return (
    <div>
      <PageHead
        eyebrow="Platform"
        title="Product modules"
        sub="The product capabilities implemented and available in this deployment. Per-organisation entitlement controls are on the roadmap; today every module is available to authorised customers."
      />
      {mods.error ? <ErrorNote message={mods.error} /> : null}
      {mods.loading && !mods.data ? <Loading /> : null}
      {mods.data ? (
        <div className="cx-grid cx-grid--2">
          {mods.data.items.map((m) => (
            <Card key={m.key} title={m.label} actions={<Badge kind="ok">{m.status}</Badge>}>
              <p className="cx-muted" style={{ margin: 0 }}>{m.description}</p>
            </Card>
          ))}
        </div>
      ) : null}
    </div>
  );
}
