const KM_PER_DEGREE_LATITUDE = 111.32;
const EARTH_RADIUS_KM = 6371;

export interface BoundingBox {
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
}

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

export const boundingBox = (latitude: number, longitude: number, radiusKm: number): BoundingBox => {
  const latitudeDelta = radiusKm / KM_PER_DEGREE_LATITUDE;
  const longitudeDelta = radiusKm / (KM_PER_DEGREE_LATITUDE * Math.cos(toRadians(latitude)));

  return {
    minLatitude: Math.max(latitude - latitudeDelta, -90),
    maxLatitude: Math.min(latitude + latitudeDelta, 90),
    minLongitude: Math.max(longitude - longitudeDelta, -180),
    maxLongitude: Math.min(longitude + longitudeDelta, 180),
  };
};

export const distanceKm = (
  fromLatitude: number,
  fromLongitude: number,
  toLatitude: number,
  toLongitude: number,
): number => {
  const deltaLatitude = toRadians(toLatitude - fromLatitude);
  const deltaLongitude = toRadians(toLongitude - fromLongitude);

  const a =
    Math.sin(deltaLatitude / 2) ** 2 +
    Math.cos(toRadians(fromLatitude)) *
      Math.cos(toRadians(toLatitude)) *
      Math.sin(deltaLongitude / 2) ** 2;

  return Math.round(EARTH_RADIUS_KM * 2 * Math.asin(Math.sqrt(a)) * 10) / 10;
};
