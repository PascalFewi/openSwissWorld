/**
 * Buildings domain (GPT chapter 08): the `building` generator for every building type and the
 * `building-part` generator that shows the reusable parts in the showroom, and the `building-study`
 * generator (measured footprints, showroom only).
 */
import type { Generator } from '../../core/generator.ts';
import { building } from './building.ts';
import { buildingPart } from './part.ts';
import { buildingStudy } from './study.ts';

export const generators: Generator[] = [building, buildingPart, buildingStudy];
