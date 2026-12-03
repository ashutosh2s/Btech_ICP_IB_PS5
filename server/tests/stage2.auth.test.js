const test = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');

const { startTestDb, clearTestDb, stopTestDb } = require('./helpers/db.helper');
const { createApp } = require('../src/app');
const { User, ROLES } = require('../src/models/User');
const { authorizeRoles } = require('../src/middleware/role.middleware');

let app;

test.before(async () => {
  await startTestDb();
  app = createApp();
});

test.beforeEach(async () => {
  await clearTestDb();
});

test.after(async () => {
  await stopTestDb();
});

test('Rider registration succeeds and hashes password', async () => {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: 'Demo Rider',
    email: 'Rider@Example.com',
    phone: '9876543210',
    password: 'StrongPassword123',
    role: 'RIDER'
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.success, true);
  assert.equal(res.body.data.user.email, 'rider@example.com');
  assert.equal(res.body.data.user.role, 'RIDER');
  assert.equal(res.body.data.user.passwordHash, undefined);
  assert.ok(res.body.data.accessToken);

  const dbUser = await User.findById(res.body.data.user.id).select('+passwordHash');
  assert.ok(dbUser);
  assert.notEqual(dbUser.passwordHash, 'StrongPassword123');
  assert.ok(dbUser.passwordHash.startsWith('$2'));
});

test('Captain registration succeeds', async () => {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: 'Demo Captain',
    phone: '9123456789',
    password: 'StrongPassword123',
    role: 'CAPTAIN'
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.user.role, 'CAPTAIN');
  assert.equal(res.body.data.user.phone, '9123456789');
});

test('Public Admin registration is rejected with 403', async () => {
  const res = await request(app).post('/api/v1/auth/register').send({
    name: 'Evil Admin',
    email: 'admin@example.com',
    password: 'StrongPassword123',
    role: 'ADMIN'
  });

  assert.equal(res.status, 403);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, 'FORBIDDEN_ROLE');
});

test('Duplicate email or phone registration is rejected with 409', async () => {
  await request(app).post('/api/v1/auth/register').send({
    name: 'First User',
    email: 'dup@example.com',
    phone: '9000000001',
    password: 'StrongPassword123',
    role: 'RIDER'
  });

  const dupEmailRes = await request(app).post('/api/v1/auth/register').send({
    name: 'Second User',
    email: 'dup@example.com',
    phone: '9000000002',
    password: 'StrongPassword123',
    role: 'RIDER'
  });
  assert.equal(dupEmailRes.status, 409);
  assert.equal(dupEmailRes.body.error.code, 'EMAIL_OR_PHONE_ALREADY_EXISTS');

  const dupPhoneRes = await request(app).post('/api/v1/auth/register').send({
    name: 'Third User',
    email: 'other@example.com',
    phone: '9000000001',
    password: 'StrongPassword123',
    role: 'CAPTAIN'
  });
  assert.equal(dupPhoneRes.status, 409);
  assert.equal(dupPhoneRes.body.error.code, 'EMAIL_OR_PHONE_ALREADY_EXISTS');
});

test('Login succeeds with email or phone and fails with generic error on wrong credentials', async () => {
  await request(app).post('/api/v1/auth/register').send({
    name: 'Login Rider',
    email: 'login@example.com',
    phone: '9888877777',
    password: 'StrongPassword123',
    role: 'RIDER'
  });

  const emailLogin = await request(app).post('/api/v1/auth/login').send({
    identifier: 'login@example.com',
    password: 'StrongPassword123'
  });
  assert.equal(emailLogin.status, 200);
  assert.ok(emailLogin.body.data.accessToken);

  const phoneLogin = await request(app).post('/api/v1/auth/login').send({
    identifier: '9888877777',
    password: 'StrongPassword123'
  });
  assert.equal(phoneLogin.status, 200);

  const badPass = await request(app).post('/api/v1/auth/login').send({
    identifier: 'login@example.com',
    password: 'WrongPassword'
  });
  assert.equal(badPass.status, 401);
  assert.equal(badPass.body.error.code, 'INVALID_CREDENTIALS');

  const unknownUser = await request(app).post('/api/v1/auth/login').send({
    identifier: 'nobody@example.com',
    password: 'WrongPassword'
  });
  assert.equal(unknownUser.status, 401);
  assert.equal(unknownUser.body.error.code, 'INVALID_CREDENTIALS');
  assert.equal(unknownUser.body.error.message, badPass.body.error.message);
});

test('GET /api/v1/auth/me requires valid JWT and rejects missing/expired tokens', async () => {
  const noToken = await request(app).get('/api/v1/auth/me');
  assert.equal(noToken.status, 401);

  const expiredToken = jwt.sign(
    { sub: '507f1f77bcf86cd799439011', role: ROLES.RIDER },
    process.env.JWT_ACCESS_SECRET,
    { expiresIn: -10 }
  );
  const expiredRes = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${expiredToken}`);
  assert.equal(expiredRes.status, 401);

  const reg = await request(app).post('/api/v1/auth/register').send({
    name: 'Auth Me Rider',
    email: 'me@example.com',
    password: 'StrongPassword123',
    role: 'RIDER'
  });

  const meRes = await request(app)
    .get('/api/v1/auth/me')
    .set('Authorization', `Bearer ${reg.body.data.accessToken}`);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.data.user.email, 'me@example.com');
});

test('authorizeRoles rejects insufficient role with 403', async () => {
  const mw = authorizeRoles(ROLES.CAPTAIN);
  let capturedError = null;
  mw({ user: { id: '123', role: ROLES.RIDER } }, {}, (err) => {
    capturedError = err;
  });
  assert.ok(capturedError);
  assert.equal(capturedError.statusCode, 403);
  assert.equal(capturedError.code, 'FORBIDDEN_ROLE');
});
