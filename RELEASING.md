# Release preparation

The release version and minimum desktop Obsidian version come from `manifest.json` (`version` and `minAppVersion`). The build leaves the version unchanged. Create tags explicitly.

## Automated checks

Use Node.js 24.19.0 from `.nvmrc`:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run check
node build/check-min-api.mjs
```

The check runs the official Obsidian ESLint recommended configuration, all tests, the TypeScript check, the production build and packaging checks. It verifies matching versions in `manifest.json`, `package.json`, `package-lock.json` and `versions.json`, license notices, runtime imports, the embedded regex worker, and the installation folder. The final command type-checks the sources against the Obsidian declarations for `manifest.minAppVersion`.

The ready-to-copy folder is `dist/custom-ribbon-toolbar/`. It contains four local files: `LICENSE`, `main.js`, `manifest.json` and `styles.css`. `LICENSE` stays in the repository and in the local package; the GitHub release assets contain only `main.js`, `manifest.json` and `styles.css`. The `Check plugin` workflow runs the same check on Windows and Linux and uploads the whole `dist/custom-ribbon-toolbar/` folder as a CI build archive; that archive is not the release asset set. Source files, the lockfile and the production `main.js` should be committed together after review.

## Manual Obsidian checks

Automated tests use API stubs and jsdom; they do not establish compatibility with the real app. Before publishing, check Obsidian 1.13.0 and the current stable desktop version with the default theme. Record the app version, OS, and results in the GitHub release description.

### Checklist

- Open an empty note and a populated note in Source mode, Live Preview and Reading view. Move the cursor into and out of a table; select and clear text. Check contextual tabs and button availability.
- Open a popout window and move a note between windows. Check properties, color/font pickers, the table grid, floating toolbar, clipboard and hidden properties in both windows.
- Open a transform dialog or chain preview, change the note in another pane, then confirm. The stale edit must be cancelled. Confirm one successful edit can be undone once.
- Run a regex search with `(a+)+$` against `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa!`. The interface should remain responsive and the action should time out without modifying the note. Repeat in a chain and in its preview.
- Sort a reading-mode table containing links and interactive content. Confirm it still works after sorting and that disabling sorting restores the row order.
- Export and import panel settings and chains. Check damaged input, duplicate IDs, merge/replace, and retry after an intentionally simulated write failure in a disposable test vault.
- Change `data.json` outside Obsidian while the plugin is loaded. Saving must pause and leave the external file intact; reloading should load the external settings. A `saveData` call that already started cannot be cancelled by `onExternalSettingsChange`, so this guard is not atomic across processes.
- Disable and re-enable the plugin while a dialog, menu or popover is open. Confirm the UI and table-sort controls are removed and return correctly after enabling. Check the console for unexpected errors.

## GitHub release and directory update

1. For an explicitly chosen new version, update `manifest.json`, `package.json`, the lockfile and the matching entry in `versions.json`, preserving earlier compatibility entries. Review the changes, commit the production `main.js` with its sources, and wait for both Windows and Linux jobs of the `Check plugin` workflow.
2. Run **Review branch → Run preview scan** in the Obsidian Community developer dashboard for the candidate branch or SHA. Resolve any automated-review findings before proceeding.
3. The `Release plugin` workflow (`.github/workflows/release.yml`) is started manually with `workflow_dispatch` and the boolean input `publish` (default `false`). Until this workflow is on the default branch, `workflow_dispatch` may be unavailable. The owner configures a protected `release` environment with required approval and a tag restriction. First run the workflow from `main` with `publish=false`: it builds and creates build provenance attestations for `main.js` and `styles.css`, but does not create a release.
4. The owner approves the release and creates a tag exactly matching `version` in `manifest.json`, for example `1.0.0`, without a `v` prefix, on the verified commit. Then run `Release plugin` from that tag with `publish=true`. The workflow verifies the tag and commit, rebuilds, attests `main.js` and `styles.css`, and waits for approval of the protected `release` environment. The publish job then rechecks the three artifact files against the recorded SHA-256 outputs, verifies the manifest version against the tag and confirms through the GitHub API that the tag still points to the build commit before creating only a draft release with those three files. It does not overwrite an existing release.
5. Verify the draft release and the build provenance attestations for `main.js` and `styles.css`. Attach only `main.js`, `manifest.json` and `styles.css`. `LICENSE` stays in the repository and in the local package. The required files must be release assets, not only inside GitHub's source archive or a ZIP. License notices are also embedded in `main.js` and the applicable CSS. Publish the draft release after these checks.
6. Use **Check for new releases** in [Obsidian Community](https://community.obsidian.md/) to verify the directory update. Do not resubmit the plugin; the directory entry already exists. Follow the [official release documentation](https://docs.obsidian.md/plugins/releasing/submit-plugin) for any additional catalog checks.

The local check does not create a release, upload files, reserve the plugin ID or update the directory.
