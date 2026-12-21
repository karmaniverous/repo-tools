/**
 * Entry point of the `repo-tools` CLI: parses `process.argv` and runs the
 * chosen command.
 *
 * @module
 */
import { createProgram } from './program.ts';

await createProgram().parseAsync();
