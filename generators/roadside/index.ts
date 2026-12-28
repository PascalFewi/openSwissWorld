/**
 * Roadside and signs (GPT chapters 06 and 07): parts, linear barriers, point objects, signs and
 * road-edge compositions. See docs/domains/roadside.md.
 */
import type { Generator } from '../../core/generator.ts';
import { barrier } from './barrier.ts';
import { roadsideEdge } from './edge.ts';
import { roadsideObject } from './object.ts';
import { roadsidePart } from './part.ts';
import { sign } from './sign.ts';

export const generators: Generator[] = [roadsidePart, barrier, roadsideObject, sign, roadsideEdge];
