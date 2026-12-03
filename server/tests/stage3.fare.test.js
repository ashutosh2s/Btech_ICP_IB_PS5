const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startTestDb, clearTestDb, stopTestDb } = require('./helpers/db.helper');
const { createApp } = require('../src/app');
const { Estimate } = require('../src/models/Estimate');
const { getOrSeedActiveSettings } = require('../src/models/Settings');
const {
  configureFareProviders,
  resetFareProviders
} = require('../src/services/fare.service');
const {
  calculateFareBreakdown,
  calculateCaptainAndPlatformSplit,
  resolveLockedFare
} = require('../src/utils/money');

let app;

async function registerAndGetToken(role, email) {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: `Test ${role}`,
    email,
    password: 'StrongPassword123',
    role
  });
  return res.body.data.accessToken;
}

test.before(async () => {
  await startTestDb();
  app = createApp();
});

test.beforeEach(async () => {
  await clearTestDb();
  resetFareProviders();
});

test.after(async () => {
  resetFareProviders();
  await stopTestDb();
});

test('Fare formula matches spec sample breakdown (14200m, 1620s => 16700 paise)', async () => {
  const settings = await getOrSeedActiveSettings();
  const fare = calculateFareBreakdown({
    distanceM: 14200,
    durationS: 1620,
    surgeMultiplier: 1,
    settings
  });

  assert.equal(fare.basePaise, 2000);
  assert.equal(fare.distancePaise, 11360);
  assert.equal(fare.timePaise, 3375);
  assert.equal(fare.totalPaise, 16700);
  assert.equal(fare.currency, 'INR');
});

test('Minimum fare is enforced for short rides and surge multiplier is applied and capped', async () => {
  const settings = await getOrSeedActiveSettings();

  const shortFare = calculateFareBreakdown({
    distanceM: 400,
    durationS: 60,
    surgeMultiplier: 1,
    settings
  });
  assert.equal(shortFare.totalPaise, 3000);

  const surgedFare = calculateFareBreakdown({
    distanceM: 10000,
    durationS: 1200,
    surgeMultiplier: 1.5,
    settings
  });
  // base 2000 + distance 8000 + time 2500 = 12500 * 1.5 = 18750 -> nearest 100 paise = 18800
  assert.equal(surgedFare.surgeMultiplier, 1.5);
  assert.equal(surgedFare.totalPaise, 18800);

  const cappedSurge = calculateFareBreakdown({
    distanceM: 10000,
    durationS: 1200,
    surgeMultiplier: 4.0,
    settings
  });
  assert.equal(cappedSurge.surgeMultiplier, 2.0);
});

test('Fare lock keeps locked fare within 20% distance variation and recalculates beyond 20%', async () => {
  const settings = await getOrSeedActiveSettings();
  const lockedFare = calculateFareBreakdown({
    distanceM: 10000,
    durationS: 1200,
    surgeMultiplier: 1,
    settings
  });

  // Exactly 20% variation (12000m vs 10000m) -> locked
  const withinLock = resolveLockedFare({
    lockedFare,
    estimatedDistanceM: 10000,
    actualDistanceM: 12000,
    actualDurationS: 1800,
    settings
  });
  assert.equal(withinLock.recalculated, false);
  assert.equal(withinLock.fare.totalPaise, lockedFare.totalPaise);
  assert.equal(
    withinLock.fare.captainSharePaise + withinLock.fare.platformFeePaise,
    withinLock.fare.totalPaise
  );

  // 25% variation (12500m vs 10000m) -> recalculated
  const beyondLock = resolveLockedFare({
    lockedFare,
    estimatedDistanceM: 10000,
    actualDistanceM: 12500,
    actualDurationS: 1500,
    settings
  });
  assert.equal(beyondLock.recalculated, true);
  assert.ok(beyondLock.fare.totalPaise > lockedFare.totalPaise);
  assert.equal(
    beyondLock.fare.captainSharePaise + beyondLock.fare.platformFeePaise,
    beyondLock.fare.totalPaise
  );
});

test('Captain and platform split always sum to final fare', () => {
  for (const totalPaise of [3000, 16700, 16735, 9999, 101]) {
    const split = calculateCaptainAndPlatformSplit(totalPaise, 80);
    assert.equal(split.captainSharePaise + split.platformFeePaise, totalPaise);
  }
});

test('POST /api/v1/fares/estimate creates Estimate with 5-min TTL and enforces RIDER role', async () => {
  configureFareProviders({
    getRoute: async () => ({ polyline: 'abc', distanceM: 14200, durationS: 1620 }),
    getSurgeMultiplier: async () => 1.0
  });

  const riderToken = await registerAndGetToken('RIDER', 'rider.fare@example.com');
  const captainToken = await registerAndGetToken('CAPTAIN', 'captain.fare@example.com');

  const payload = {
    pickup: { address: 'GLA University Gate', lat: 27.4924, lng: 77.6737 },
    drop: { address: 'Mathura Junction', lat: 27.492, lng: 77.673 }
  };

  // Captain cannot request rider fare estimate
  const forbiddenRes = await request(app)
    .post('/api/v1/fares/estimate')
    .set('Authorization', `Bearer ${captainToken}`)
    .send(payload);
  assert.equal(forbiddenRes.status, 403);

  // Client-supplied fare field is rejected
  const tamperedRes = await request(app)
    .post('/api/v1/fares/estimate')
    .set('Authorization', `Bearer ${riderToken}`)
    .send({ ...payload, totalPaise: 100 });
  assert.equal(tamperedRes.status, 400);

  const res = await request(app)
    .post('/api/v1/fares/estimate')
    .set('Authorization', `Bearer ${riderToken}`)
    .send(payload);

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.distanceM, 14200);
  assert.equal(res.body.data.durationS, 1620);
  assert.equal(res.body.data.fare.totalPaise, 16700);
  assert.ok(res.body.data.estimateId);

  const saved = await Estimate.findById(res.body.data.estimateId);
  assert.ok(saved);
  assert.deepEqual(saved.pickup.point.coordinates, [77.6737, 27.4924]);
  const ttlMs = saved.expiresAt.getTime() - saved.createdAt.getTime();
  assert.ok(ttlMs >= 4.9 * 60 * 1000 && ttlMs <= 5.1 * 60 * 1000);
});
