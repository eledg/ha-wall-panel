// Runs the e2e suite in the Playwright Docker image that matches the installed
// @playwright/test, so the version lives only in package.json / the lockfile and
// Dependabot's single bump keeps the image in step. Linux text rendering differs
// from macOS, hence the container (see docs/e2e.md).
//
//   node scripts/e2e-docker.ts           # run the tests
//   node scripts/e2e-docker.ts update    # regenerate the baselines
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const lock = readFileSync('pnpm-lock.yaml', 'utf8');
const version = /^ {2}'@playwright\/test@(\d+\.\d+\.\d+)':/m.exec(lock)?.[1];
if (!version) {
  console.error('Could not find @playwright/test in pnpm-lock.yaml');
  process.exit(1);
}

// The image's Node has no corepack, so install the pinned pnpm with npm.
const pnpm = (
  JSON.parse(readFileSync('package.json', 'utf8')) as { packageManager: string }
).packageManager.split('+')[0];

const script = process.argv[2] === 'update' ? 'test:e2e:update' : 'test:e2e';
const image = `mcr.microsoft.com/playwright:v${version}-noble`;
console.log(`Using ${image}`);

// The anonymous node_modules volume keeps the container's install off the host's.
const result = spawnSync(
  'docker',
  [
    'run',
    '--rm',
    '-v',
    `${process.cwd()}:/w`,
    '-v',
    '/w/node_modules',
    '-w',
    '/w',
    image,
    'sh',
    '-c',
    `npm install -g ${pnpm} && pnpm install --frozen-lockfile && pnpm ${script}`,
  ],
  { stdio: 'inherit' },
);
process.exit(result.status ?? 1);
