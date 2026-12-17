import { Section, Eyebrow, Button } from "../components/primitives.js";

export function NotFound() {
  return (
    <Section tone="dark">
      <div style={{ textAlign: "center", maxWidth: 560, marginInline: "auto", paddingBlock: "40px" }}>
        <Eyebrow>Error 404</Eyebrow>
        <h1 className="w-h1 w-mt-s">This page could not be found.</h1>
        <p className="w-lead w-mt-m" style={{ marginInline: "auto" }}>
          The link may be out of date, or the page may have moved. Let's get you back on track.
        </p>
        <div className="w-flex w-mt-l" style={{ justifyContent: "center" }}>
          <Button to="/" variant="light" arrow>
            Back to home
          </Button>
          <Button to="/platform" variant="outline">
            Explore the platform
          </Button>
        </div>
      </div>
    </Section>
  );
}
