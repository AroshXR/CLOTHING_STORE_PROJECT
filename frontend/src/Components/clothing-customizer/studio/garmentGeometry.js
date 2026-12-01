import { createAdaptedMeshes } from './garmentAdapted';
import { createApparelMeshes } from './garmentApparel';
import { createHatMeshes } from './garmentHats';

export function createGarmentMeshes(type, options = {}) {
  if (type === 'cap' || type === 'bucket-hat') return createHatMeshes(type);
  const adapted = createAdaptedMeshes(options.nodes, type);
  return adapted || createApparelMeshes(type, options);
}
