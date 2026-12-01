# End-to-end tests

`pnpm test:e2e` runs Playwright (`e2e/`) against `vite --mode mock`, so it needs
no token or HA. It runs in CI as the `e2e` job.

- **Display:** 944 x 459 CSS px at a pixel ratio of 1.5, touch, `en-GB`,
  `Europe/London` (see `docs/display.md`). The mock config pins the app's own
  `locale` and `timeZone` to the same, so baselines do not depend on the machine.
- **Deterministic:** the page clock is fixed (`page.clock`), so the time, date and
  forecast hours never change. The mock overlay is hidden and the pixel shift
  (`src/hooks/use-pixel-shift.ts`) is held still, so baselines never depend on its path or
  step. A separate test checks that it moves.
- **Baselines:** `e2e/__screenshots__/`, one per screenshot, with no platform in
  the name. Font rendering differs between macOS and Linux, so the baselines are
  Linux ones, taken from CI.

## Updating baselines

Local macOS runs will not match the Linux baselines. After an intended UI change,
regenerate them in the same Docker image CI uses. The image version is read
from the lockfile, so it always matches `@playwright/test`:

```sh
pnpm test:e2e:docker:update
```

`pnpm test:e2e:docker` runs the tests the same way.

Without Docker, run the `e2e` job in CI, download the `playwright-report`
artifact and copy the rendered `*-actual.png` over the baseline.
