const FARE_VARIATION_THRESHOLD = 0.2;

/**
 * Compute fare breakdown in integer paise.
 * Total is rounded to the nearest rupee (100 paise) per spec Section 9.2,
 * and clamped to settings.minFarePaise.
 */
function calculateFareBreakdown({ distanceM, durationS, surgeMultiplier = 1, settings }) {
  if (!Number.isFinite(distanceM) || distanceM <= 0) {
    throw new Error('distanceM must be a positive number');
  }
  if (!Number.isFinite(durationS) || durationS <= 0) {
    throw new Error('durationS must be a positive number');
  }

  const clampedSurge = Math.min(Math.max(Number(surgeMultiplier) || 1, 1), settings.surgeCap || 2.0);
  const distanceKm = distanceM / 1000;
  const durationMin = durationS / 60;

  const basePaise = Math.round(settings.baseFarePaise);
  const distancePaise = Math.round(settings.perKmPaise * distanceKm);
  const timePaise = Math.round(settings.perMinutePaise * durationMin);

  const rawPaise = basePaise + distancePaise + timePaise;
  const surgedPaise = rawPaise * clampedSurge;
  const roundedToRupeePaise = Math.round(surgedPaise / 100) * 100;
  const totalPaise = Math.max(Math.round(settings.minFarePaise), roundedToRupeePaise);

  return {
    basePaise,
    distancePaise,
    timePaise,
    surgeMultiplier: clampedSurge,
    totalPaise,
    currency: settings.currency || 'INR'
  };
}

/**
 * Split integer paise between captain and platform so captainSharePaise + platformFeePaise === totalPaise.
 */
function calculateCaptainAndPlatformSplit(totalPaise, captainSharePct = 80) {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) {
    throw new Error('totalPaise must be a non-negative integer');
  }
  const captainSharePaise = Math.round((totalPaise * captainSharePct) / 100);
  const platformFeePaise = totalPaise - captainSharePaise;
  return {
    captainSharePaise,
    platformFeePaise
  };
}

/**
 * Fare-lock policy (Section 9.3):
 * If actual distance varies by <= 20% from estimated distance, keep locked fare.
 * Duration changes alone do not trigger recalculation; only > 20% distance variation recalculates.
 */
function resolveLockedFare({
  lockedFare,
  estimatedDistanceM,
  actualDistanceM,
  actualDurationS,
  settings
}) {
  const variation = Math.abs(actualDistanceM - estimatedDistanceM) / estimatedDistanceM;

  if (variation <= FARE_VARIATION_THRESHOLD) {
    const split = calculateCaptainAndPlatformSplit(lockedFare.totalPaise, settings.captainSharePct);
    return {
      recalculated: false,
      variation,
      fare: {
        basePaise: lockedFare.basePaise,
        distancePaise: lockedFare.distancePaise,
        timePaise: lockedFare.timePaise,
        surgeMultiplier: lockedFare.surgeMultiplier,
        totalPaise: lockedFare.totalPaise,
        captainSharePaise: split.captainSharePaise,
        platformFeePaise: split.platformFeePaise,
        currency: lockedFare.currency || settings.currency || 'INR'
      }
    };
  }

  const recalculated = calculateFareBreakdown({
    distanceM: actualDistanceM,
    durationS: actualDurationS,
    surgeMultiplier: lockedFare.surgeMultiplier,
    settings
  });
  const split = calculateCaptainAndPlatformSplit(recalculated.totalPaise, settings.captainSharePct);

  return {
    recalculated: true,
    variation,
    fare: {
      ...recalculated,
      captainSharePaise: split.captainSharePaise,
      platformFeePaise: split.platformFeePaise
    }
  };
}

module.exports = {
  FARE_VARIATION_THRESHOLD,
  calculateFareBreakdown,
  calculateCaptainAndPlatformSplit,
  resolveLockedFare
};
