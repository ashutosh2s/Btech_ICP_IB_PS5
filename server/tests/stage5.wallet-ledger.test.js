const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');

const { startTestDb, clearTestDb, stopTestDb } = require('./helpers/db.helper');
const { createApp } = require('../src/app');
const { Ride, RIDE_STATUS, PAYMENT_STATUS } = require('../src/models/Ride');
const { User } = require('../src/models/User');
const { Wallet } = require('../src/models/Wallet');
const { Transaction, TRANSACTION_TYPES } = require('../src/models/Transaction');
const { configureFareProviders, resetFareProviders } = require('../src/services/fare.service');
const rideService = require('../src/services/ride.service');
const ledgerService = require('../src/services/ledger.service');
const socketHooks = require('../src/services/socket.hooks');

let app;

async function registerUser(role, email) {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: `Test ${role}`,
    email,
    password: 'StrongPassword123',
    role
  });
  return {
    user: res.body.data.user,
    token: res.body.data.accessToken
  };
}

async function moveRideToStarted({ rider, captain, paymentMethod = 'WALLET' }) {
  const estRes = await request(app)
    .post('/api/v1/fares/estimate')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({
      pickup: { address: 'GLA Gate', lat: 27.4924, lng: 77.6737 },
      drop: { address: 'Mathura Junction', lat: 27.505, lng: 77.685 }
    });

  const rideRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ estimateId: estRes.body.data.estimateId, paymentMethod });
  const rideId = rideRes.body.data.ride.id;

  await rideService.confirmCaptainAssignment({ rideId, captainId: captain.user.id });

  let otp = null;
  const unsub = socketHooks.subscribeHook('rideOtp', (payload) => {
    if (payload.rideId === rideId) otp = payload.otp;
  });

  await request(app)
    .post(`/api/v1/rides/${rideId}/arrived`)
    .set('Authorization', `Bearer ${captain.token}`);
  unsub();

  await request(app)
    .post(`/api/v1/rides/${rideId}/start`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ otp });

  return { rideId, otp, lockedTotalPaise: estRes.body.data.fare.totalPaise };
}

test.before(async () => {
  await startTestDb();
  app = createApp();
});

test.beforeEach(async () => {
  await clearTestDb();
  resetFareProviders();
  socketHooks.resetSocketHooks();
  configureFareProviders({
    getRoute: async () => ({ polyline: 'demo', distanceM: 14200, durationS: 1620 }),
    getSurgeMultiplier: async () => 1.0
  });
});

test.after(async () => {
  resetFareProviders();
  socketHooks.resetSocketHooks();
  await stopTestDb();
});

test('Top-up increases rider wallet and rejects duplicate reference', async () => {
  const rider = await registerUser('RIDER', 'rider.topup@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.topup@example.com');

  // Captain cannot call rider demo top-up
  const capRes = await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ amountPaise: 10000 });
  assert.equal(capRes.status, 403);

  const topupRes = await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 50000, reference: 'topup-ref-001' });
  assert.equal(topupRes.status, 201);
  assert.equal(topupRes.body.data.wallet.balancePaise, 50000);
  assert.equal(topupRes.body.data.transaction.type, TRANSACTION_TYPES.TOPUP);

  // Duplicate reference rejected
  const dupRefRes = await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 10000, reference: 'topup-ref-001' });
  assert.equal(dupRefRes.status, 409);
  assert.equal(dupRefRes.body.error.code, 'DUPLICATE_TRANSACTION_REFERENCE');

  const walletRes = await request(app)
    .get('/api/v1/wallet')
    .set('Authorization', `Bearer ${rider.token}`);
  assert.equal(walletRes.status, 200);
  assert.equal(walletRes.body.data.wallet.balancePaise, 50000);
});

test('Wallet ride completion atomically creates rider debit, captain credit, and platform fee', async () => {
  const rider = await registerUser('RIDER', 'rider.wallet@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.wallet@example.com');

  await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 50000 });

  const { rideId } = await moveRideToStarted({ rider, captain, paymentMethod: 'WALLET' });

  // Complete within 20% distance variation -> locked fare 16700 paise
  const completeRes = await request(app)
    .post(`/api/v1/rides/${rideId}/complete`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ actualDistanceM: 14600, actualDurationS: 1700 });

  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.body.data.ride.status, RIDE_STATUS.COMPLETED);
  assert.equal(completeRes.body.data.ride.paymentStatus, PAYMENT_STATUS.PAID);
  assert.equal(completeRes.body.data.ride.fare.totalPaise, 16700);
  assert.equal(completeRes.body.data.ride.fare.captainSharePaise, 13360);
  assert.equal(completeRes.body.data.ride.fare.platformFeePaise, 3340);

  // Rider wallet: 50000 - 16700 = 33300
  const riderWallet = await ledgerService.getWalletBalance(rider.user.id);
  assert.equal(riderWallet.balancePaise, 33300);

  // Captain wallet: 13360
  const captainWallet = await ledgerService.getWalletBalance(captain.user.id);
  assert.equal(captainWallet.balancePaise, 13360);

  // Platform wallet: 3340
  const platformWallet = await Wallet.findOne({ ownerKey: ledgerService.PLATFORM_OWNER_KEY });
  assert.equal(platformWallet.balancePaise, 3340);

  // Exact 3 ride-settlement transactions
  const rideTxs = await Transaction.find({ rideId }).sort({ createdAt: 1 });
  assert.equal(rideTxs.length, 3);
  const types = rideTxs.map((t) => t.type).sort();
  assert.deepEqual(types, [
    TRANSACTION_TYPES.CAPTAIN_EARNING,
    TRANSACTION_TYPES.PLATFORM_FEE,
    TRANSACTION_TYPES.RIDE_PAYMENT
  ]);

  // Rider transaction history includes TOPUP and RIDE_PAYMENT
  const txRes = await request(app)
    .get('/api/v1/wallet/transactions')
    .set('Authorization', `Bearer ${rider.token}`);
  assert.equal(txRes.status, 200);
  assert.equal(txRes.body.data.transactions.length, 2);
});

test('Insufficient wallet balance falls back to CASH_DUE and flags rider', async () => {
  const rider = await registerUser('RIDER', 'rider.lowbal@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.lowbal@example.com');

  await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 1000 }); // Only ₹10 vs ₹167 fare

  const { rideId } = await moveRideToStarted({ rider, captain, paymentMethod: 'WALLET' });

  const completeRes = await request(app)
    .post(`/api/v1/rides/${rideId}/complete`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ actualDistanceM: 14200, actualDurationS: 1620 });

  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.body.data.ride.status, RIDE_STATUS.COMPLETED);
  assert.equal(completeRes.body.data.ride.paymentStatus, PAYMENT_STATUS.CASH_DUE);

  const riderWallet = await ledgerService.getWalletBalance(rider.user.id);
  assert.equal(riderWallet.balancePaise, 1000); // Untouched, never negative

  const flaggedUser = await User.findById(rider.user.id);
  assert.equal(flaggedUser.isPaymentFlagged, true);

  const rideTxs = await Transaction.find({ rideId });
  assert.equal(rideTxs.length, 0);
});

test('Concurrent and repeated ride completion requests do not double-charge', async () => {
  const rider = await registerUser('RIDER', 'rider.conc@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.conc@example.com');

  await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 50000 });

  const { rideId } = await moveRideToStarted({ rider, captain, paymentMethod: 'WALLET' });

  // Fire two completion requests concurrently
  const [res1, res2] = await Promise.all([
    request(app)
      .post(`/api/v1/rides/${rideId}/complete`)
      .set('Authorization', `Bearer ${captain.token}`)
      .send({ actualDistanceM: 14200, actualDurationS: 1620 }),
    request(app)
      .post(`/api/v1/rides/${rideId}/complete`)
      .set('Authorization', `Bearer ${captain.token}`)
      .send({ actualDistanceM: 14200, actualDurationS: 1620 })
  ]);

  assert.ok([200, 409].includes(res1.status));
  assert.ok([200, 409].includes(res2.status));
  assert.ok(res1.status === 200 || res2.status === 200);

  // Sequential replay is idempotent
  const replay = await request(app)
    .post(`/api/v1/rides/${rideId}/complete`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ actualDistanceM: 14200, actualDurationS: 1620 });
  assert.equal(replay.status, 200);
  assert.equal(replay.body.data.idempotent, true);

  // Verify exactly ONE debit occurred
  const riderWallet = await ledgerService.getWalletBalance(rider.user.id);
  assert.equal(riderWallet.balancePaise, 50000 - 16700);
  const rideTxs = await Transaction.find({ rideId });
  assert.equal(rideTxs.length, 3);
});

test('Late rider cancellation (>2 min after ACCEPTED) charges ₹20 fee once', async () => {
  const rider = await registerUser('RIDER', 'rider.latecancel@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.latecancel@example.com');

  await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 10000 });

  const estRes = await request(app)
    .post('/api/v1/fares/estimate')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({
      pickup: { address: 'GLA Gate', lat: 27.4924, lng: 77.6737 },
      drop: { address: 'Mathura Junction', lat: 27.505, lng: 77.685 }
    });

  const rideRes = await request(app)
    .post('/api/v1/rides')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ estimateId: estRes.body.data.estimateId, paymentMethod: 'WALLET' });
  const rideId = rideRes.body.data.ride.id;

  await rideService.confirmCaptainAssignment({ rideId, captainId: captain.user.id });

  // Backdate acceptedAt by 3 minutes
  await Ride.findByIdAndUpdate(rideId, {
    'timestamps.acceptedAt': new Date(Date.now() - 3 * 60 * 1000)
  });

  // Two concurrent cancel requests should only charge cancellation fee once
  const [c1, c2] = await Promise.all([
    request(app)
      .post(`/api/v1/rides/${rideId}/cancel`)
      .set('Authorization', `Bearer ${rider.token}`)
      .send({ reason: 'Taking too long' }),
    request(app)
      .post(`/api/v1/rides/${rideId}/cancel`)
      .set('Authorization', `Bearer ${rider.token}`)
      .send({ reason: 'Taking too long' })
  ]);

  const statuses = [c1.status, c2.status].sort();
  assert.deepEqual(statuses, [200, 409]);

  const riderWallet = await ledgerService.getWalletBalance(rider.user.id);
  const captainWallet = await ledgerService.getWalletBalance(captain.user.id);
  assert.equal(riderWallet.balancePaise, 8000); // 10000 - 2000
  assert.equal(captainWallet.balancePaise, 2000);

  const cancelTxs = await Transaction.find({ rideId, type: TRANSACTION_TYPES.CANCEL_FEE });
  assert.equal(cancelTxs.length, 2);
});

test('Transaction ledger blocks updates and deletions', async () => {
  const rider = await registerUser('RIDER', 'rider.immutable@example.com');
  await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 5000 });

  await assert.rejects(
    async () => Transaction.updateOne({}, { $set: { amountPaise: 99999 } }),
    /append-only/
  );
  await assert.rejects(
    async () => Transaction.deleteOne({}),
    /append-only/
  );
});

test('Cash ride completion marks CASH_DUE without debiting rider wallet', async () => {
  const rider = await registerUser('RIDER', 'rider.cash@example.com');
  const captain = await registerUser('CAPTAIN', 'captain.cash@example.com');

  await request(app)
    .post('/api/v1/wallet/topup')
    .set('Authorization', `Bearer ${rider.token}`)
    .send({ amountPaise: 50000 });

  const { rideId } = await moveRideToStarted({ rider, captain, paymentMethod: 'CASH' });

  const completeRes = await request(app)
    .post(`/api/v1/rides/${rideId}/complete`)
    .set('Authorization', `Bearer ${captain.token}`)
    .send({ actualDistanceM: 14200, actualDurationS: 1620 });

  assert.equal(completeRes.status, 200);
  assert.equal(completeRes.body.data.ride.status, RIDE_STATUS.COMPLETED);
  assert.equal(completeRes.body.data.ride.paymentStatus, PAYMENT_STATUS.CASH_DUE);
  assert.equal(completeRes.body.data.ride.fare.totalPaise, 16700);
  assert.equal(completeRes.body.data.ride.fare.captainSharePaise, 13360);
  assert.equal(completeRes.body.data.ride.fare.platformFeePaise, 3340);

  const riderWallet = await ledgerService.getWalletBalance(rider.user.id);
  assert.equal(riderWallet.balancePaise, 50000);
});
