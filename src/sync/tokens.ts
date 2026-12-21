/**
 * Template tokens: `{{name}}` not preceded by `$` is replaced with the
 * token's value, so GitHub expressions (`${{ … }}`) are copied untouched;
 * an unknown token is an error. Pure.
 *
 * @module
 */

/** The tokens `repo-tools` documents for its own templates. */
export const builtInTokens: Readonly<Record<string, string>> = {
  /** The `karmaniverous/ci` major the synced caller pins (Decision 42). */
  ciMajor: '1',
};

/** A token name: a letter, then letters and digits. */
export const tokenNamePattern = /^[A-Za-z][A-Za-z0-9]*$/;

/** `{{…}}` with no `$` before it; the capture is everything between the braces. */
const tokenPattern = /(?<!\$)\{\{([^{}]*)\}\}/g;

/**
 * Replace every token in a template.
 *
 * @param content - The template's text.
 * @param tokens - The known tokens and their values.
 * @param source - The template's path, for the error message.
 * @returns The text with every token replaced.
 * @throws Error naming the template and the token when a token is unknown.
 */
export const renderTokens = (
  content: string,
  tokens: Readonly<Record<string, string>>,
  source: string,
): string =>
  content.replace(tokenPattern, (match, name: string) => {
    if (!Object.hasOwn(tokens, name))
      throw new Error(
        `${source}: unknown token ${match}; known tokens: ${Object.keys(tokens).join(', ')}`,
      );
    return tokens[name];
  });
