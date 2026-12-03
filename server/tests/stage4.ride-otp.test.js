const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startTestDb, clearTestDb, stopTestDb } = require('./helpers/db.helper');
const { createApp } = require('../src/app');
const { Estimate } = require('../src/models/Estimate');
const { Ride, RIDE_STATUS } = require('../src/models/Ride');
const rideService = require('../src/services/ride.service');
const socketHooks = require('../src/services/socket.hooks');

let app;

async function registerUser(role, email) {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: `User ${role}`,
    email,
    password: 'StrongPassword123',
    role
  });
  return {
    user: res.body.data.user,
    token: res.body.data.accessToken
  };
}

async function createEstimateForRider(riderToken) {
  const res = await request(app)
    .post('/api/v1/fares/estimate')
    .set('Authorization', `Bearer ${riderToken}`)
    .send({
      pickup: { address: 'GLA Gate', lat: 27.4924, lng: 77.6737 },
      drop: { address: 'Mathura Junction', lat: 27.505, lng: 77.685 }
    });
  return res.body.data;
}

test.before(async () => {
  await startTestDb();
  app = createApp();
});

test.beforeEach(async () => {
  await clearTestDb();
  socketHooks.resetSocketHooks();
});

test.after(async () => {
  socketHooks.resetSocketHooks();
  await stopTestDb();
});

test('Rider creates ride from own valid estimate and cannot use another rider or expired estimate', async () => {
  const rider1 = await registerUser('RIDER', 'rider1@example.com');
  const rider2 = await registerUser('RIDER', 'rider2@example.com');
  const estimate = await createEstimateForRider(rider1.token);

  // Rider 2 cannot use Rider 1's estimate
  const otherRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider2.token}`)
    .send({ estimateId: estimate.estimateId, paymentMethod: 'CASH' });
  assert.equal(otherRes.status, 403);

  // Expired estimate is rejected
  const expiredEstimate = await createEstimateForRider(rider2.token);
  await Estimate.findByIdAndUpdate(expiredEstimate.estimateId, {
    expiresAt: new Date(Date.now() - 1000)
  });
  const expiredRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider2.token}`)
    .send({ estimateId: expiredEstimate.estimateId, paymentMethod: 'WALLET' });
  assert.equal(expiredRes.status, 409);
  assert.equal(expiredRes.body.error.code, 'ESTIMATE_EXPIRED');

  // Rider 1 books valid estimate
  const createRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider1.token}`)
    .send({ estimateId: estimate.estimateId, paymentMethod: 'WALLET' });
  assert.equal(createRes.status, 201);
  assert.equal(createRes.body.data.ride.status, RIDE_STATUS.REQUESTED);
  assert.equal(createRes.body.data.ride.captainId, null);

  // Rider 2 cannot access Rider 1's ride
  const privateRes = await request(app)
    .get(`/api/v1/rides/${createRes.body.data.ride.id}`)
    .set('Authorization', `Bearer ${rider2.token}`);
  assert.equal(privateRes.status, 403);
});

test('Ride moves REQUESTED -> ACCEPTED -> ARRIVED -> STARTED with secure OTP', async () => {
  const rider = await registerUser('RIDER', 'rider.flow@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.flow@example.com');
  const otherCaptain = await registerUser('CAPTAIN', 'captain.other@example.com');

  const estimate = await createEstimateForRider(rider.token);
  const createRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ estimateId: estimate.estimateId, paymentMethod: 'WALLET' });
  const rideId = createRes.body.data.ride.id;

  // Cannot mark arrived before captain assignment
  const earlyArrived = await request(app)
    .post(`/api/v1/rides/${rideId}/arrived`)
    .set('Authorization', `Bearer ${captain.token}`);
  assert.equal(earlyArrived.status, 403);

  // Member 1 assignment hook assigns captain
  const assigned = await rideService.confirmCaptainAssignment({
    rideId,
    captainId: captain.user.id
  });
  assert.equal(assigned.status, RIDE_STATUS.ACCEPTED);

  // Unassigned captain cannot mark arrived
  const wrongCaptainArrived = await request(app)
    .post(`/api/v1/rides/${rideId}/arrived`)
    .set('Authorization', `Bearer ${otherCaptain.token}`);
  assert.equal(wrongCaptainArrived.status, 403);

  let deliveredOtp = null;
  socketHooks.subscribeHook('rideOtp', (payload) => {
    deliveredOtp = payload;
  });

  // Assigned captain marks arrived -> OTP generated, hashed in DB, never returned to captain
  const arrivedRes = await request(app)
    .post(`/api/v1/rides/${rideId}/arrived`)
    .set('Authorization', `Bearer ${captain.token}`);
  assert.equal(arrivedRes.status, 200);
  assert.equal(arrivedRes.body.data.ride.status, RIDE_STATUS.ARRIVED);
  assert.equal(arrivedRes.body.data.ride.otp, undefined);
  assert.equal(arrivedRes.body.data.ride.otpHash, undefined);

  assert.ok(deliveredOtp);
  assert.match(deliveredOtp.otp, /^\d{4}$/);
  assert.equal(deliveredOtp.riderId, rider.user.id);

  const dbRide = await Ride.findById(rideId).select('+otpHash');
  assert.ok(dbRide.otpHash);
  assert.notEqual(dbRide.otpHash, deliveredOtp.otp);

  // Correct OTP starts ride and clears OTP hash
  const startRes = await request(app)
    .post(`/api/v1/rides/${rideId}/start`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ otp: deliveredOtp.otp });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.body.data.ride.status, RIDE_STATUS.STARTED);

  const dbStarted = await Ride.findById(rideId).select('+otpHash');
  assert.equal(dbStarted.otpHash, null);
});

test('OTP locks after 5 failed attempts and rejects expired OTP', async () => {
  const rider = await registerUser('RIDER', 'rider.otp@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.otp@example.com');

  const estimate = await createEstimateForRider(rider.token);
  const createRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ estimateId: estimate.estimateId, paymentMethod: 'CASH' });
  const rideId = createRes.body.data.ride.id;

  await rideService.confirmCaptainAssignment({ rideId, captainId: captain.user.id });

  let deliveredOtp = null;
  socketHooks.subscribeHook('rideOtp', (payload) => {
    deliveredOtp = payload.otp;
  });

  await request(app)
    .post(`/api/v1/rides/${rideId}/arrived`)
    .set('Authorization', `Bearer ${captain.token}`);

  const wrongOtp = deliveredOtp === '0000' ? '9999' : '0000';

  for (let i = 1; i <= 4; i += 1) {
    const failRes = await request(app)
      .post(`/api/v1/rides/${rideId}/start`)
      .set('Authorization', `Bearer ${captain.token}`)
      .send({ otp: wrongOtp });
    assert.equal(failRes.status, 400);
    assert.equal(failRes.body.error.code, 'OTP_INVALID');
  }

  // 5th failed attempt locks further attempts
  const fifthFail = await request(app)
    .post(`/api/v1/rides/${rideId}/start`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ otp: wrongOtp });
  assert.equal(fifthFail.status, 409);
  assert.equal(fifthFail.body.error.code, 'OTP_ATTEMPTS_EXCEEDED');

  // Even the valid OTP is now rejected
  const lockedRes = await request(app)
    .post(`/api/v1/rides/${rideId}/start`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ otp: deliveredOtp });
  assert.equal(lockedRes.status, 409);
  assert.equal(lockedRes.body.error.code, 'OTP_ATTEMPTS_EXCEEDED');

  // Test expired OTP on another ride
  const est2 = await createEstimateForRider(rider.token);
  const ride2Res = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ estimateId: est2.estimateId, paymentMethod: 'CASH' });
  const ride2Id = ride2Res.body.data.ride.id;

  await rideService.confirmCaptainAssignment({ rideId: ride2Id, captainId: captain.user.id });
  await request(app)
    .post(`/api/v1/rides/${ride2Id}/arrived`)
    .set('Authorization', `Bearer ${captain.token}`);

  await Ride.findByIdAndUpdate(ride2Id, { otpExpiresAt: new Date(Date.now() - 1000) });

  const expiredOtpRes = await request(app)
    .post(`/api/v1/rides/${ride2Id}/start`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ otp: '1234' });
  assert.equal(expiredOtpRes.status, 400);
  assert.equal(expiredOtpRes.body.error.code, 'OTP_EXPIRED');
});

test('Cancel ride enforces terminal state and history/me returns caller rides', async () => {
  const rider = await registerUser('RIDER', 'rider.cancel@example.com');
  const estimate = await createEstimateForRider(rider.token);

  const createRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ estimateId: estimate.estimateId, paymentMethod: 'CASH' });
  const rideId = createRes.body.data.ride.id;

  const cancelRes = await request(app)
    .post(`/api/v1/rides/${rideId}/cancel`)
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ reason: 'Changed my plans' });
  assert.equal(cancelRes.status, 200);
  assert.equal(cancelRes.body.data.ride.status, RIDE_STATUS.CANCELLED);

  // Terminal ride cannot be cancelled again
  const secondCancel = await request(app)
    .post(`/api/v1/rides/${rideId}/cancel`)
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ reason: 'Again' });
  assert.equal(secondCancel.status, 409);

  const historyRes = await request(app)
    .get('/api/v1/rides/history/me')
    .set('Authorization', `Bearer ${rider.token}`);
  assert.equal(historyRes.status, 200);
  assert.equal(historyRes.body.data.rides.length, 1);
  assert.equal(historyRes.body.data.rides[0].id, rideId);
});
