/**
 * The TypeDoc plugin `typedoc/base.json` loads: puts each published
 * package's current release on the docs home page, under its title, makes
 * `replaceText` work when TypeDoc merges packages, and asks for no comment
 * on a property that no source declares. Reads the repo's `package.json`
 * files.
 *
 * @module
 */
import { type Application, Converter, MarkdownEvent } from 'typedoc';

import { addUnderTitle, formatReleases, readReleases } from './releases.ts';
import { replaceText } from './replacements.ts';
import { disownUndeclared } from './undocumentable.ts';

/**
 * TypeDoc's plugin entry.
 *
 * @param app - The TypeDoc application.
 */
export const load = ({ converter, options, renderer }: Application): void => {
  converter.on(Converter.EVENT_RESOLVE_END, ({ project }) => {
    disownUndeclared(project);
  });
  renderer.preRenderAsyncJobs.push(async ({ project }) => {
    project.readme = addUnderTitle(
      project.readme ?? [],
      formatReleases(await readReleases()),
    );
  });
  renderer.on(MarkdownEvent.PARSE, (page) => {
    if (options.getValue('entryPointStrategy') === 'packages')
      page.parsedText = replaceText(
        page.parsedText,
        options.getValue('replaceText'),
      );
  });
};
