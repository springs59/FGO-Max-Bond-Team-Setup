# Release notes requirement

For every new app version, replace `docs/native-release.md` with a clearly labeled
`本次发布（x.y.z）：` section describing the user-visible changes in that version. Keep only the
current version in this file; do not append past versions. Update
`docs/native-update-notes.md` to the same current-version-only notes (the updater format may
omit the `本次发布` heading). Historical notes stay available on their own GitHub Release pages
or can be copied to `docs/release-history/`.

- Include both added features and fixes, and update outdated statements about removed behavior.
- Write public release notes for users, not developers: only state what was added or which
  user-visible bug was fixed. Do not include root causes, protocol/API names, internal
  implementation details, test/verification steps, CI job results, commit hashes, or developer
  instructions in the release notes. Leave those details in commits and PR discussions.
- Do not rely only on the release-request `reason` field; the release workflow takes the public
  release notes from `docs/native-release.md`.
- The release-publishing workflow copies `docs/native-release.md` as-is to the GitHub Release
  body. Do not put old version sections or the long product manual into it.
- The legacy `refresh-native-release-notes.yml` sync workflow is disabled; do not re-enable its
  old base-version targeting. Release notes are captured at build/publish time. If notes are
  corrected after publication, update the intended release page explicitly.
- Before building, verify the version number in the notes matches the intended release.
- After publishing, open the GitHub Release page and verify the new version notes are visible.
  If an older template was used, update the release body immediately.
