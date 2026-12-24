# Release preparation

Version `1.0.0` requires Obsidian `1.13.0` or later on desktop. The build leaves the version unchanged. Create tags explicitly.

## Automated checks

Use Node.js 24.19.0 from `.nvmrc`:

```sh
npm ci --ignore-scripts
npm run check
node build/check-min-api.mjs
```

The check runs the official Obsidian ESLint recommended configuration, all tests, the TypeScript check, the production build and packaging checks. It verifies matching versions in `manifest.json`, `package.json`, `package-lock.json` and `versions.json`, license notices, runtime imports, the embedded regex worker, and the installation folder. The final command type-checks the sources against the Obsidian declarations for `manifest.minAppVersion`.

The ready-to-copy folder is `dist/custom-ribbon-toolbar/`. GitHub Actions runs the same check on Windows and Linux. Source files, the lockfile and the built `main.js` should be committed together after review.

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

## GitHub release and submission

1. Publish the repository with its README, LICENSE, source, build configuration and lockfile. Review and commit the final changes.
2. For an explicitly chosen new version, update `manifest.json`, `package.json`, the lockfile and the matching entry in `versions.json`. Preserve earlier compatibility entries. Run the checks again.
3. Create a GitHub release whose tag exactly matches the version in `manifest.json`, for example `1.0.0`, without a `v` prefix.
4. Attach `main.js`, `manifest.json` and `styles.css` individually from the verified installation folder. Attach `LICENSE` as well. The required files must be release assets, not only inside GitHub's source archive or a ZIP. License notices are also embedded in `main.js` and the applicable CSS.
5. Submit through [community.obsidian.md](https://community.obsidian.md/) using the [current official submission instructions](https://docs.obsidian.md/plugins/releasing/submit-plugin). Resolve any automated-review feedback before publishing the directory entry.

The local check does not create a release, upload files, reserve the plugin ID or submit to the directory.
