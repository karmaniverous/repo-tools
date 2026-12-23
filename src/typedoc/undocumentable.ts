/**
 * Tells TypeDoc's documentation check which properties nobody can document:
 * those TypeScript works out from a type, such as the values of a `z.enum`,
 * which no line of source declares. Changes the project it is given.
 *
 * @module
 */
import {
  type ProjectReflection,
  ReflectionKind,
  ReflectionSymbolId,
} from 'typedoc';

/** The package such a property is said to come from. No package has this name, so TypeDoc asks none for its comment. */
const nowhere = '<no source>';

/**
 * Leave the properties that no source declares out of the documentation
 * check. TypeDoc takes them for the package in the current directory.
 *
 * @param project - The converted project, before it is validated.
 */
export const disownUndeclared = (project: ProjectReflection): void => {
  for (const property of project.getReflectionsByKind(
    ReflectionKind.Property,
  )) {
    const id = project.getSymbolIdFromReflection(property);
    if (id?.packagePath === '')
      project.registerSymbolId(
        property,
        new ReflectionSymbolId({
          packageName: nowhere,
          packagePath: '',
          qualifiedName: id.qualifiedName,
        }),
      );
  }
};
