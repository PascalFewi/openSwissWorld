/**
 * Transit generators (GPT chapters 09A infrastructure and 09B fleet): track profiles, rail
 * parts, vehicles, structures, station fixtures, ropeways and rail compositions.
 */
import type { Generator } from '../../core/generator.ts';
import { railEnsemble } from './ensemble.ts';
import { railFixture } from './fixtures/index.ts';
import { conveyor } from './conveyor.ts';
import { lift } from './lift.ts';
import { railPart } from './parts/index.ts';
import { railProfile } from './profile.ts';
import { railStructure } from './structures/index.ts';
import { railVehicle } from './vehicle/index.ts';

export const generators: Generator[] = [railProfile, railPart, railVehicle, railStructure, railFixture, lift, conveyor, railEnsemble];
