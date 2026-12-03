export type FarmCoordinates = {
  latitude: number;
  longitude: number;
};

let cachedLocation: { coordinates: FarmCoordinates; expiresAt: number } | null = null;
let pendingLocation: Promise<FarmCoordinates | null> | null = null;

export function getCurrentLocation(forceRefresh = false): Promise<FarmCoordinates | null> {
  if (!navigator.geolocation) return Promise.resolve(null);
  if (!forceRefresh && cachedLocation && cachedLocation.expiresAt > Date.now()) {
    return Promise.resolve(cachedLocation.coordinates);
  }
  if (pendingLocation) return pendingLocation;

  const request = new Promise<FarmCoordinates | null>((resolve) => {
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          const location = { latitude: coords.latitude, longitude: coords.longitude };
          cachedLocation = { coordinates: location, expiresAt: Date.now() + 300_000 };
          resolve(location);
        },
        () => resolve(null),
        { enableHighAccuracy: false, maximumAge: 300_000, timeout: 10_000 },
      );
    } catch {
      resolve(null);
    }
  });
  pendingLocation = request;
  void request.finally(() => {
    if (pendingLocation === request) pendingLocation = null;
  });
  return request;
}
