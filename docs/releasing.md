# Releasing

Pushing a version tag makes GitHub Actions build every installer and attach them
to a draft release. You review the draft and publish it.

| Built by GitHub Actions | Files |
|---|---|
| Windows x64 | `.exe`, `.msi` |
| macOS Apple Silicon | `.dmg`, `.app.tar.gz` |
| Linux x64 | `.deb`, `.rpm`, `.AppImage` |

## Publish a release

1. For a new version, change it in all three files. They must match.

   - `package.json`
   - `src-tauri/Cargo.toml`
   - `src-tauri/tauri.conf.json`

   Then update the lock files and commit:

   ```bash
   npm install --package-lock-only
   (cd src-tauri && cargo check)
   git commit -am "packaging: bump version to 0.2.0"
   ```

   The first release, 0.1.0, is already set.

2. Merge to `main`.

   ```bash
   git push origin comfyui-backend
   gh pr create --base main --fill
   gh pr merge --merge
   ```

   If the merge is refused because of conflicts, run `git merge origin/main` on your
   branch, resolve them, push, and merge again. Don't continue until
   `gh pr view --json state` says `MERGED`.

3. Tag `main` and push the tag.

   ```bash
   git switch main
   git pull --ff-only origin main
   git log -1 --oneline                      # must be the merge you just made
   ls .github/workflows/release.yml          # must exist
   git tag v0.1.0
   git push origin v0.1.0
   ```

   A tag on an older commit without that workflow file builds nothing.

4. Watch the build. The first one takes 15-30 minutes.

   ```bash
   gh run watch
   ```

5. Open the draft on the
   [Releases page](https://github.com/Rubans231/kotoba-no-kizuna/releases), test at
   least one installer, edit the notes, and press **Publish release**. Or:

   ```bash
   gh release edit v0.1.0 --draft=false
   ```

## Test the build without releasing

Once the workflow is on `main`:

```bash
gh workflow run release.yml
```

The installers are attached to the run under **Actions**, not to a release.

## If a build fails or the tag is on the wrong commit

Fix it on `main`, then move the tag. Skip the first command if there is no draft release.

```bash
gh release delete v0.1.0 --yes
git push origin :refs/tags/v0.1.0
git tag -f v0.1.0
git push origin v0.1.0
```

Only do this before publishing. Afterwards, release a new version.

## Build locally

```bash
npm run tauri build
```

On Arch and Fedora, prefix it with `NO_STRIP=true`. Output goes to
`src-tauri/target/release/bundle/`. Only the current system's installers are built.

Use the GitHub Actions files for public releases, not local ones:

- A local Linux build runs only on systems with the same or newer glibc.
- Local builds contain paths from your computer, including your user name.

### Upload local builds by hand

```bash
cd src-tauri/target/release/bundle
sha256sum deb/*.deb rpm/*.rpm appimage/*.AppImage > SHA256SUMS
gh release create v0.1.0 --draft --title "Kotoba no Kizuna v0.1.0" --generate-notes \
  deb/*.deb rpm/*.rpm appimage/*.AppImage SHA256SUMS
```

Without `gh`: open **Releases → Draft a new release**, choose the tag, drag the
files in, and save.

If the tag doesn't exist yet, publishing this draft creates it, which also starts
the GitHub Actions build. Use one method per version.

## App icon

To replace the icon, start from a square 1024×1024 PNG:

```bash
npm run tauri icon path/to/icon.png
```

Keep the files listed under `bundle.icon` in `tauri.conf.json` and delete the rest.
