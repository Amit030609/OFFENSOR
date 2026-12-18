-- 0022_exposure_remediation
-- M10.2 — connect the CTEM lifecycle to the existing remediation engine.
--
-- Validated exposures mobilise remediation by opening a remediation item
-- (@offensor/command). Allow 'exposure' as a remediation source product so the
-- exposure lifecycle and the remediation board are one connected workflow
-- rather than two parallel ones.

ALTER TABLE remediation_items DROP CONSTRAINT IF EXISTS remediation_items_source_product_check;
ALTER TABLE remediation_items
  ADD CONSTRAINT remediation_items_source_product_check
  CHECK (source_product IN ('proof','darkwatch','exposure'));
