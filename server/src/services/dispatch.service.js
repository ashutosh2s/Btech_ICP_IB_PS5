
const SEARCH_RADII_KM = [2, 4, 6];
const MAX_LOCATION_AGE_MS = 30 * 1000;
const OFFER_TIMEOUT_MS = 15000;

// Convert GeoJSON or { lat, lng } into a common format.
function getCoordinates(location) {
  if (!location) {
    throw new Error("Location is required");
  }

  let lat;
  let lng;

  if (Array.isArray(location.coordinates)) {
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

// Calculate distance between two GPS points using Haversine formula.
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

  return (
    2 *
    earthRadiusKm *
    Math.atan2(Math.sqrt(value), Math.sqrt(1 - value))
  );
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
      if (captain.status !== "ONLINE") return false;

      if (captain.currentRideId != null) return false;

      if (excluded.has(String(captain._id))) return false;

      if (!captain.lastSeenAt) return false;

      const lastSeen = new Date(captain.lastSeenAt).getTime();

      if (
        !Number.isFinite(lastSeen) ||
        now - lastSeen > MAX_LOCATION_AGE_MS ||
        now < lastSeen
      ) {
        return false;
      }

      if (!captain.location) return false;

      return true;
    })
    .map((captain) => ({
      ...captain,
      distanceKm: getDistanceKm(
        pickupCoordinates,
        captain.location
      )
    }))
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

// Wait for a captain's response, with a timeout.
function waitForCaptainResponse(
  captain,
  waitForResponse,
  timeoutMs = OFFER_TIMEOUT_MS
) {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (response) => {
      if (settled) return;

      settled = true;
      clearTimeout(timer);
      resolve(response);
    };

    const timer = setTimeout(() => {
      finish("TIMEOUT");
    }, timeoutMs);

    Promise.resolve()
      .then(() => waitForResponse(captain))
      .then((response) => finish(response))
      .catch(() => finish("DECLINED"));
  });
}

// Offer the ride to one captain at a time.
async function offerCaptainsSequentially({
  captains,
  sendOffer,
  waitForResponse,
  timeoutMs = OFFER_TIMEOUT_MS
}) {
  for (const captain of captains) {
    await sendOffer(captain);

    const response = await waitForCaptainResponse(
      captain,
      waitForResponse,
      timeoutMs
    );

    if (response === "ACCEPTED") {
      return {
        status: "ACCEPTED",
        captainId: captain._id
      };
    }
  }

  return {
    status: "NO_CAPTAIN"
  };
}

module.exports = {
  SEARCH_RADII_KM,
  MAX_LOCATION_AGE_MS,
  OFFER_TIMEOUT_MS,
  getCoordinates,
  getDistanceKm,
  findNearbyCaptains,
  findCaptainsWithExpandingRadius,
  waitForCaptainResponse,
  offerCaptainsSequentially
};
