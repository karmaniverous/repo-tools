/**
 * The TypeDoc plugin `typedoc/base.json` loads: puts each published
 * package's current release on the docs home page, under its title, and
 * makes `replaceText` work when TypeDoc merges packages. Reads the repo's
 * `package.json` files.
 *
 * @module
 */
import { type Application, MarkdownEvent } from 'typedoc';

import { addUnderTitle, formatReleases, readReleases } from './releases.ts';
import { replaceText } from './replacements.ts';

/**
 * TypeDoc's plugin entry.
 *
 * @param app - The TypeDoc application.
 */
export const load = ({ options, renderer }: Application): void => {
  renderer.preRenderAsyncJobs.push(async ({ project }) => {
    const markdown = formatReleases(await readReleases());
    if (markdown !== '')
      project.readme = addUnderTitle(project.readme ?? [], markdown);
  });
  renderer.on(MarkdownEvent.PARSE, (page) => {
    if (options.getValue('entryPointStrategy') === 'packages')
      page.parsedText = replaceText(
        page.parsedText,
        options.getValue('replaceText'),
      );
  });
};
