# Curve-vs-score proof-gap probes (2026-12-27)

Read-only diagnostic scripts for `docs/curve-vs-score-proof-gap.md`.
Run from the repository root with Node 24 (the bundled Node 24.22.3 is fine).

```sh
node scripts/curve-vs-score-gap/scan-generated.mjs
node scripts/curve-vs-score-gap/formation-gap.mjs --expansion-ms=3000
```

- `scan-generated.mjs` prints which checked-in generated index mentions
  JP 4000806, its coverage label, base data version and whether it is a result
  or only a factor input. No network, no writes.
- `formation-gap.mjs` builds the JP formation domain (~31 s), finds the
  deduplicated profile used by 4000806 (`JP-formation-468`, first quest
  4000801), compares the profile's own/helper options with the score solver's
  domain and computes a deliberately loose anonymous all-hit upper bound at
  B=5436. With `--expansion-ms=3000` it also measures the first seconds of the
  actual-data global-curve expansion. No files are written.
- `anonymousUpperBound()` is in `lib.mjs`; its doc comment lists every
  relaxation it makes. It is a relaxation for reasoning, not a legal team
  generator and not a production upper-bound implementation.

Baseline measurement + CPU profile for the score solver:

```sh
node scripts/benchmark-quest-party-special-rules.mjs off 30000 4000806 null false
mkdir -p test-output/curve-gap/prof
node --cpu-prof --cpu-prof-dir=test-output/curve-gap/prof ^
  --cpu-prof-name=bench-30s.cpuprofile ^
  scripts/benchmark-quest-party-special-rules.mjs off 30000 4000806 null false
node scripts/curve-vs-score-gap/summarize-cpuprofile.mjs ^
  test-output/curve-gap/prof/bench-30s.cpuprofile
```

The CPU-profile summarizer prints both self and inclusive sample time. The
inclusive column can exceed 100% for recursive functions; quote the
`guidance.rank` line (54.5%) rather than recursive ancestors.

The experimental "one maximal Grand-seat representative" numbers in the report
were produced from an **analysis-only copy** of the sources under
`test-output/curve-gap/src-instrumented` (ignored by git). The copy adds
counters and changes only the optimizing-phase Grand-seat subset enumeration;
the product sources are untouched. Recreate the copy from scratch if needed;
it is not part of the deliverable or a shipped change.
