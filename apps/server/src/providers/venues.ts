import type { VenueCandidate, VenueCategoryFilter } from '@yatra/shared';

export interface VenueSearchParams {
  lat: number;
  lng: number;
  radiusMeters: number;
  category: VenueCategoryFilter;
}

export interface VenueSearchResult {
  candidates: VenueCandidate[];
  provider: 'overpass' | 'google' | 'none';
  attribution: string;
  unavailableReason: string | null;
}

export interface VenueProvider {
  readonly name: 'overpass' | 'google' | 'none';
  searchNearby(params: VenueSearchParams): Promise<VenueSearchResult>;
  getPlaceDetails(venueId: string): Promise<VenueCandidate | null>;
}

export class DisabledVenueProvider implements VenueProvider {
  readonly name = 'none' as const;

  async searchNearby(): Promise<VenueSearchResult> {
    return {
      candidates: [],
      provider: 'none',
      attribution: '',
      unavailableReason: 'Venue discovery is currently disabled on this server.',
    };
  }

  async getPlaceDetails(): Promise<null> {
    return null;
  }
}
