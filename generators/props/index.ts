/**
 * Props domain: street furniture, small structures, shopfronts and farm items.
 * Seven kinds, one generator each; the type files choose a `form` and its parameters.
 */
import type { Generator } from '../../core/generator.ts';
import { farm } from './farm.ts';
import { fixture } from './fixture.ts';
import { fountain } from './fountain.ts';
import { furniture } from './furniture.ts';
import { lamp } from './lamp.ts';
import { shopfront } from './shopfront.ts';
import { structure } from './structure.ts';

export const generators: Generator[] = [furniture, lamp, fountain, fixture, structure, shopfront, farm];
