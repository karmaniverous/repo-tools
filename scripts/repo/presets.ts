/**
 * Proves the packed presets, templates and scripts where they run: in each
 * fixture repo, installs the tarball and the peer tools at the versions this
 * repo tests with, syncs, and runs the repo's own `npm run verify`. Writes
 * only under the directory it is given.
 *
 * @module
 */
import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { type RepoFiles, writeFiles } from '../../src/testing/repoFiles.ts';
import { exec, fail, git, indent, node, npm, step } from './exec.ts';
import { appRepo, libraryRepo, workspacesRepo } from './fixtures.ts';

/** Where the tarball and this repo are. */
export interface PresetsSource {
  /** This repo's root, whose installed tools set the versions to test with. */
  repoRoot: string;
  /** The packed tarball. */
  tarball: string;
}

const manifestSchema = z.object({
  peerDependencies: z.record(z.string(), z.string()),
});
const versionSchema = z.object({ version: z.string() });

/** release-it reads `.release-it.ts` through c12: load it the same way. */
const loadReleaseConfig = `import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.resolve('release-it/package.json'));
const { loadConfig } = await import(pathToFileURL(require.resolve('c12')).href);
const { config } = await loadConfig({
  name: 'release-it',
  configFile: '.release-it',
  packageJson: true,
  rcFile: false,
  envName: false,
});
console.log(JSON.stringify(config));
`;

const releaseConfigSchema = z.object({
  git: z.object({ tagName: z.string() }),
  npm: z.object({ publish: z.boolean() }),
});

/** `name@version` for each peer, `@types/node` and `vite`, as this repo installed them. */
const toolSpecs = async (repoRoot: string): Promise<string[]> => {
  const { peerDependencies } = manifestSchema.parse(
    JSON.parse(await readFile(join(repoRoot, 'package.json'), 'utf8')),
  );
  return Promise.all(
    [...Object.keys(peerDependencies), '@types/node', 'vite'].map(
      async (name) => {
        const { version } = versionSchema.parse(
          JSON.parse(
            await readFile(
              join(repoRoot, 'node_modules', name, 'package.json'),
              'utf8',
            ),
          ),
        );
        return `${name}@${version}`;
      },
    ),
  );
};

/** One repo to prove the tarball on. */
interface Proof {
  /** What it is, for the log. */
  label: string;
  /** Its files before the first sync. */
  files: RepoFiles;
  /** A package that releases, the tag its releases get, and whether npm gets it. */
  release: { dir: string; tagName: string; publish: boolean };
  /** What its docs home page must say, and must not; a repo without docs has none. */
  home?: { says: string[]; omits: string[] };
  /** Whether that package gets the `check-siblings` script. */
  siblings?: boolean;
}

const proofs: Proof[] = [
  {
    label: 'library repo',
    files: libraryRepo,
    release: { dir: '.', tagName: '${version}', publish: true },
    home: { says: ['releases/tag/1.0.0'], omits: [] },
  },
  {
    label: 'workspaces repo',
    files: workspacesRepo,
    release: {
      dir: 'packages/client',
      tagName: 'client/${version}',
      publish: true,
    },
    home: {
      says: ['releases/tag/core/1.0.0', 'releases/tag/client/1.0.0'],
      omits: ['Left out of the docs', 'TYPEDOC_EXCLUDE'],
    },
    siblings: true,
  },
  {
    label: 'app repo',
    files: appRepo,
    release: { dir: '.', tagName: '${version}', publish: false },
  },
];

/** Whether a command succeeds. */
const passes = (run: () => unknown): boolean => {
  try {
    run();
    return true;
  } catch {
    return false;
  }
};

/** Check a repo's docs: its home page, and that an undocumented export fails them. */
const proveDocs = async (
  dir: string,
  label: string,
  packageDir: string,
  { says, omits }: NonNullable<Proof['home']>,
): Promise<void> => {
  const page = await readFile(join(dir, 'docs', 'index.html'), 'utf8');
  const missing = says.filter((text) => !page.includes(text));
  const extra = omits.filter((text) => page.includes(text));
  if (missing.length + extra.length > 0)
    fail(
      `${label}: docs home page lacks [${missing.join(', ')}] and has [${extra.join(', ')}]`,
    );
  step(`${label}: the docs home page shows each package's current release`);

  await appendFile(
    join(dir, packageDir, 'src', 'index.ts'),
    'export const undocumented = 1;\n',
  );
  if (passes(() => npm(['run', 'docs'], dir)))
    fail(`${label}: docs pass with an undocumented export`);
  step(`${label}: docs fail on an undocumented export`);
};

/** Sync, install and verify one repo in `dir`, then check its docs and release config. */
const prove = async (
  dir: string,
  specs: string[],
  { label, files, release, home, siblings = false }: Proof,
): Promise<void> => {
  await writeFiles(dir, files);
  git(['init', '--quiet'], dir);
  npm(
    [
      'install',
      '--save-dev',
      '--no-audit',
      '--no-fund',
      '--ignore-scripts',
      '--prefer-offline',
      ...specs,
    ],
    dir,
  );
  exec('repo-tools', ['sync'], dir);
  npm(['run', 'format:fix'], dir);
  const out = npm(['run', 'verify'], dir);
  if (process.env.PACK_CHECK_VERBOSE) console.log(indent(out));
  step(`${label}: synced by the tarball, npm run verify passes`);

  if (home !== undefined) await proveDocs(dir, label, release.dir, home);

  const config = releaseConfigSchema.parse(
    JSON.parse(
      node(
        ['--input-type=module', '--eval', loadReleaseConfig],
        join(dir, release.dir),
      ),
    ),
  );
  if (config.git.tagName !== release.tagName)
    fail(`${label}: release-it tags ${config.git.tagName}`);
  if (config.npm.publish !== release.publish)
    fail(`${label}: release-it publishes: ${String(config.npm.publish)}`);
  step(
    `${label}: release-it loads the seeded config and ${release.publish ? 'publishes' : 'leaves npm alone'}`,
  );

  if (!siblings) return;
  npm(['run', 'check-siblings'], join(dir, release.dir));
  step(`${label}: the synced check-siblings script passes`);
};

/**
 * Sync a library repo, a workspaces repo and an app repo from the tarball, and run each
 * one's own `npm run verify`.
 *
 * @param dir - A directory to build the repos in.
 * @param source - The tarball and this repo's root.
 * @throws Error when any gate fails.
 */
export const provePresets = async (
  dir: string,
  { repoRoot, tarball }: PresetsSource,
): Promise<void> => {
  const specs = [tarball, ...(await toolSpecs(repoRoot))];
  for (const [index, proof] of proofs.entries())
    await prove(join(dir, String(index)), specs, proof);
};
