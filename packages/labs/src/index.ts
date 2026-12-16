/**
 * @offensor/labs
 *
 * Offensor Labs: the tenant research & advisory library. Each organisation
 * curates threat intelligence, detection content, playbooks and research,
 * keyed on the Engine assessment domains and optionally grounded in its own
 * signed evidence.
 *
 * Honesty: advisories are the tenant's own curated knowledge; references and
 * evidence links are recorded as given, never fabricated or presented as
 * authoritative third-party findings.
 */
export { AdvisoryId } from "./ids.js";
export {
  createAdvisory,
  updateAdvisory,
  setAdvisoryStatus,
  listAdvisories,
  getAdvisory,
  libraryStats,
  type Advisory,
  type AdvisoryCategory,
  type AdvisoryStatus,
  type AdvisoryReference,
  type CreateAdvisoryInput,
  type UpdateAdvisoryInput,
  type AdvisoryFilter,
  type LibraryStats,
} from "./advisories.js";
