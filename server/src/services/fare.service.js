const { Estimate } = require('../models/Estimate');
const { getOrSeedActiveSettings } = require('../models/Settings');
const { calculateFareBreakdown } = require('../utils/money');
const ApiError = require('../utils/ApiError');

const ESTIMATE_TTL_MS = 5 * 60 * 1000;

/**
 * Fallback Haversine route estimator used only when Member 3's OSRM/ORS
 * routing service is not plugged in during standalone backend testing.
 */
function haversineDistanceM(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const defaultProviders = {
  async getRoute({ pickup, drop }) {
    const straightM = haversineDistanceM(pickup.lat, pickup.lng, drop.lat, drop.lng);
    // Apply 1.3x urban road factor and ~24 km/h (6.67 m/s) average bike speed
    const distanceM = Math.max(500, Math.round(straightM * 1.3));
    const durationS = Math.max(120, Math.round(distanceM / 6.67));
    return {
      polyline: '',
      distanceM,
      durationS
    };
  },
  async getSurgeMultiplier() {
    return 1.0;
  }
};

let activeProviders = { ...defaultProviders };

function configureFareProviders(customProviders = {}) {
  activeProviders = {
    getRoute: customProviders.getRoute || defaultProviders.getRoute,
    getSurgeMultiplier: customProviders.getSurgeMultiplier || defaultProviders.getSurgeMultiplier
  };
}

function resetFareProviders() {
  activeProviders = { ...defaultProviders };
}

async function createFareEstimate({ riderId, pickup, drop }) {
  const route = await activeProviders.getRoute({ pickup, drop });
  if (!route || !Number.isFinite(route.distanceM) || route.distanceM <= 0 || !Number.isFinite(route.durationS) || route.durationS <= 0) {
    throw new ApiError(502, 'ROUTING_UNAVAILABLE', 'Unable to calculate route distance and duration');
  }

  const settings = await getOrSeedActiveSettings();
  const rawSurge = await activeProviders.getSurgeMultiplier({ pickup, drop, settings });
  const fare = calculateFareBreakdown({
    distanceM: route.distanceM,
    durationS: route.durationS,
    surgeMultiplier: rawSurge,
    settings
  });

  const expiresAt = new Date(Date.now() + ESTIMATE_TTL_MS);

  const estimate = await Estimate.create({
    riderId,
    pickup: {
      address: pickup.address,
      point: {
        type: 'Point',
        coordinates: [pickup.lng, pickup.lat] // GeoJSON [lng, lat]
      }
    },
    drop: {
      address: drop.address,
      point: {
        type: 'Point',
        coordinates: [drop.lng, drop.lat]
      }
    },
    route: {
      polyline: route.polyline || '',
      distanceM: Math.round(route.distanceM),
      durationS: Math.round(route.durationS)
    },
    fare,
    expiresAt
  });

  return {
    estimateId: estimate._id.toString(),
    distanceM: estimate.route.distanceM,
    durationS: estimate.route.durationS,
    fare: estimate.fare,
    expiresAt: estimate.expiresAt.toISOString()
  };
}

module.exports = {
  createFareEstimate,
  configureFareProviders,
  resetFareProviders,
  ESTIMATE_TTL_MS
};
