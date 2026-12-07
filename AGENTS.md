# Instructions for AI Coding Agents

These instructions apply to the entire repository.

## Sine Mod Manifest and Versioning

- Every Sine-distributed mod must include a valid `version` field in its root `theme.json`. Never publish or commit a Sine mod manifest without it.
- Use semantic versioning (`MAJOR.MINOR.PATCH`) unless this project already documents a different established versioning scheme.
- Bump the version for every published update that changes user-visible behavior, styling, scripts, preferences, compatibility, or installation/update metadata. Do not bump for unrelated repository maintenance that does not change the distributed mod.
- Keep the manifest version aligned with the mod's actual state; do not reuse a version for different published contents.
- Every published update must include `updatedAt` in `theme.json`. Sine uses this timestamp for update detection; changing `version` alone is not sufficient.
- Set `updatedAt` to the actual current UTC time in full ISO 8601 format, including seconds and the trailing `Z` (for example, `2026-12-07T12:49:24Z`). Never use a date-only value or invent a future timestamp.
- Validate `theme.json` as JSON and check that `version` is present and valid and `updatedAt` is a full UTC timestamp before committing or publishing.
- After publishing, fetch `theme.json` from the target branch and verify the final version and timestamp.
