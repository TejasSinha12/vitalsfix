# Releasing a new version

npm releases are published by GitHub Actions (`.github/workflows/release.yml`) with npm trusted publishing:
no npm token is stored anywhere.

1. Bump the version and push it:
   ```bash
   npm version minor -m "Release %s"   # or patch / major; makes a commit and a vX.Y.Z tag
   git push --follow-tags
   ```
2. On GitHub, open **Releases → Draft a new release**, pick the new `vX.Y.Z` tag, write what changed, and
   **Publish release**.
3. The Release workflow checks the tag matches `package.json`, runs the tests, and publishes to npm with
   provenance. Watch it under **Actions**.

## One-time setup (already done once per package)

On npmjs.com: the package → **Settings** → **Trusted Publisher** → **GitHub Actions**, with
organization or user `TejasSinha12`, repository `vitalsfix`, workflow filename `release.yml`.
