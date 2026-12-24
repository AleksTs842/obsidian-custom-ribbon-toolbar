# Development rules

## Versions and releases

- Use Semantic Versioning (`MAJOR.MINOR.PATCH`). Leave the version unchanged for ordinary commits.
- Bump the version or create a Git tag only when the user explicitly requests that action or a release.
- For a release, update `manifest.json`, `package.json`, both root version fields in `package-lock.json`, and `CHANGELOG.md`. Add the release and its minimum Obsidian version to `versions.json`, keeping previous public entries.
- Follow `RELEASING.md` and commit the verified production `main.js` with the sources. Use the exact version from `manifest.json` as the tag, without a `v` prefix.

## Working files

Keep all work plans, draft specifications, and development notes in `_plans/`. Keep this directory in `.gitignore` and leave its contents out of commits.
