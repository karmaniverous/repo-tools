/**
 * Waits for the registry to show versions that were just published, which can
 * take npm several minutes. Asks the registry again and again, and writes a
 * line and a dot for each try, so that it is seen to be alive on any console.
 * Changes nothing, so it can be stopped at any time.
 *
 * @module
 */
import { npmHasVersion, type PublishedVersion } from '../util/npm.ts';

/** How {@link awaitPublished} waits. */
export interface AwaitOptions {
  /** Takes the progress text; standard output by default. */
  write?: (text: string) => void;
  /** Milliseconds between two tries; 15 seconds by default. */
  interval?: number;
  /** How many times to ask again; 40 by default, which is about 10 minutes. */
  tries?: number;
}

/** `name version`, for each. */
const listed = (versions: readonly PublishedVersion[]): string =>
  versions.map(({ name, version }) => `${name} ${version}`).join(', ');

/** On Windows a process that Ctrl+C ends has failed, and npm then prints an error block; so end it here, as a success. */
const stopping = (write: (text: string) => void) => () => {
  write('\nStopped. Nothing was changed.\n');
  process.exit(0);
};

/**
 * Wait until the registry shows every version, or the tries run out. Writes
 * nothing when it shows them all at once. Ctrl+C meanwhile ends the process.
 *
 * @param versions - The versions to look for.
 * @param cwd - The directory whose npm config signs in.
 * @param options - Where progress goes, and how long to wait.
 * @returns The versions it still doesn't show.
 * @throws Error when the registry gives no answer.
 */
export const awaitPublished = async (
  versions: readonly PublishedVersion[],
  cwd: string,
  {
    write = (text) => process.stdout.write(text),
    interval = 15_000,
    tries = 40,
  }: AwaitOptions = {},
): Promise<PublishedVersion[]> => {
  const notShown = (among: readonly PublishedVersion[]) =>
    among.filter((version) => !npmHasVersion(version, cwd));
  const stop = stopping(write);
  process.once('SIGINT', stop);
  try {
    let missing = notShown(versions);
    if (missing.length === 0) return missing;
    const minutes = String(Math.ceil((interval * tries) / 60_000));
    write(
      [
        `npm doesn't show ${listed(missing)} yet. A new release can take several minutes to appear.`,
        `Looking again for up to ${minutes} min. Nothing has been changed, so you can stop with Ctrl+C.`,
        '',
      ].join('\n'),
    );
    for (let left = tries; left > 0 && missing.length > 0; left--) {
      await new Promise((resolve) => setTimeout(resolve, interval));
      write('.');
      missing = notShown(missing);
    }
    write('\n');
    return missing;
  } finally {
    // A Ctrl+C while npm ran, which blocks this process, is only heard when
    // Node next polls. One immediate can come before that, two can't.
    for (let i = 0; i < 2; i++)
      await new Promise((resolve) => setImmediate(resolve));
    process.off('SIGINT', stop);
  }
};
