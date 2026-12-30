# Release notes requirement

For every new app version, update the top of `docs/native-release.md` with a clearly labeled
`本次发布（x.y.z）：` section describing the user-visible changes in that version.

- Include both added features and fixes, and update outdated statements about removed behavior.
- Write public release notes for users, not developers: only state what was added or which
  user-visible bug was fixed. Do not include root causes, protocol/API names, internal
  implementation details, test/verification steps, CI job results, commit hashes, or developer
  instructions in the release notes. Leave those details in commits and PR discussions.
- Do not rely only on the release-request `reason` field; the release workflow takes the public
  release notes from `docs/native-release.md`.
- Before building, verify the version number in the notes matches the intended release.
- After publishing, open the GitHub Release page and verify the new version notes are visible.
  If an older template was used, update the release body immediately.
