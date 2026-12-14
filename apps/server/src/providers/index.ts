import type { AppEnv } from '../config/env.js';
import { GooglePlacesVenueProvider } from './googlePlaces.js';
import { OverpassVenueProvider } from './overpass.js';
import { DisabledVenueProvider, type VenueProvider } from './venues.js';

export function createVenueProvider(env: AppEnv): VenueProvider {
  if (env.VENUE_PROVIDER === 'google') {
    return new GooglePlacesVenueProvider(env);
  }
  if (env.VENUE_PROVIDER === 'overpass') {
    return new OverpassVenueProvider(env);
  }
  return new DisabledVenueProvider();
}

export type { VenueProvider, VenueSearchParams, VenueSearchResult } from './venues.js';
