const SEARCH_RADII_KM = [2, 4, 6];
const MAX_LOCATION_AGE_MS = 30 * 1000;

// Convert GeoJSON or { lat, lng } into a common format.
function getCoordinates(location) {
  if (!location) {
    throw new Error("Location is required");
  }

  let lat;
  let lng;

  if (location.type === "Point" && Array.isArray(location.coordinates)) {
    [lng, lat] = location.coordinates;
  } else if (Array.isArray(location.coordinates)) {
    [lng, lat] = location.coordinates;
  } else {
    lat = Number(location.lat);
    lng = Number(location.lng);
  }

  lat = Number(lat);
  lng = Number(lng);

  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lng) ||
    lat < -90 ||
    lat > 90 ||
    lng < -180 ||
    lng > 180
  ) {
    throw new Error("Invalid latitude or longitude");
  }

  return { lat, lng };
}

// Haversine formula: calculate distance between two GPS points.
function getDistanceKm(pointA, pointB) {
  const a = getCoordinates(pointA);
  const b = getCoordinates(pointB);

  const toRadians = (degree) => (degree * Math.PI) / 180;

  const earthRadiusKm = 6371;

  const latDifference = toRadians(b.lat - a.lat);
  const lngDifference = toRadians(b.lng - a.lng);

  const value =
    Math.sin(latDifference / 2) ** 2 +
    Math.cos(toRadians(a.lat)) *
      Math.cos(toRadians(b.lat)) *
      Math.sin(lngDifference / 2) ** 2;

  const distance =
    2 *
    earthRadiusKm *
    Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));

  return distance;
}

// Find online, available and recently active captains.
function findNearbyCaptains({
  captains,
  pickup,
  radiusKm,
  excludedCaptainIds = [],
  now = Date.now()
}) {
  const pickupCoordinates = getCoordinates(pickup);
  const excluded = new Set(excludedCaptainIds.map(String));

  return captains
    .filter((captain) => {
      // Captain must be online.
      if (captain.status !== "ONLINE") {
        return false;
      }

      // Captain must not already have a ride.
      if (captain.currentRideId != null) {
        return false;
      }

      // Skip captains already offered this ride.
      if (excluded.has(String(captain._id))) {
        return false;
      }

      // Skip stale captain locations.
      if (!captain.lastSeenAt) {
        return false;
      }

      const lastSeen = new Date(captain.lastSeenAt).getTime();

      if (
        !Number.isFinite(lastSeen) ||
        now - lastSeen > MAX_LOCATION_AGE_MS
      ) {
        return false;
      }

      if (!captain.location) {
        return false;
      }

      return true;
    })
    .map((captain) => {
      const distanceKm = getDistanceKm(
        pickupCoordinates,
        captain.location
      );

      return {
        ...captain,
        distanceKm
      };
    })
    .filter((captain) => captain.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);
}
// Search captains by gradually increasing radius.
function findCaptainsWithExpandingRadius({
  captains,
  pickup,
  excludedCaptainIds = [],
  now = Date.now()
}) {
  for (const radiusKm of SEARCH_RADII_KM) {

    const nearbyCaptains = findNearbyCaptains({
      captains,
      pickup,
      radiusKm,
      excludedCaptainIds,
      now
    });

    // Stop when captains are found.
    if (nearbyCaptains.length > 0) {
      return {
        radiusKm,
        captains: nearbyCaptains
      };
    }
  }

  return {
    radiusKm: null,
    captains: []
  };
}

// Send a ride offer to one captain at a time.
async function offerCaptainsSequentially({
  captains,
  sendOffer,
  waitForResponse
}) {
  for (const captain of captains) {
    // Send offer only to the current captain.
    await sendOffer(captain);

    // Wait for this captain's response.
    const response = await waitForResponse(captain);

    if (response === "ACCEPTED") {
      return {
        status: "ACCEPTED",
        captainId: captain._id
      };
    }

    // DECLINED or another unsuccessful response:
    // continue to the next captain.
  }

  return {
    status: "NO_CAPTAIN"
  };
}

module.exports = {
  SEARCH_RADII_KM,
  MAX_LOCATION_AGE_MS,
  getCoordinates,
  getDistanceKm,
  findNearbyCaptains,
  findCaptainsWithExpandingRadius,
  offerCaptainsSequentially
};
