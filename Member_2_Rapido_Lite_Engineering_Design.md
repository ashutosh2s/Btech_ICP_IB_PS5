# Rapido-lite --- Member 2 Engineering Design Specification

## Authentication, Ride Management & Money

**Document type:** Implementation-ready technical design\
**Owner:** Member 2\
**Git branch:** `feature/auth-ride-money`\
**Project:** PS-05 --- Rapido-lite Bike Taxi Platform\
**Backend stack:** Node.js, Express.js, MongoDB, Mongoose, Socket.io
integration, JWT, bcrypt\
**Status:** Development specification

------------------------------------------------------------------------

# 1. Purpose and Scope

This document is the source of truth for Member 2's backend module. It
is written so an AI coding agent (Antigravity) can implement the module
incrementally without inventing architecture or changing agreed
contracts.

Member 2 owns:

1.  Rider and Captain registration/login.
2.  JWT authentication and role-based authorization.
3.  Ride creation and ride lifecycle business logic.
4.  Secure ride OTP generation and verification.
5.  Fare calculation and fare-lock rules.
6.  Wallet/mock payment and transaction ledger.
7.  Captain earnings and platform commission.

The application has three roles:

-   `RIDER`
-   `CAPTAIN`
-   `ADMIN`

Admin accounts are seeded by the team. Public registration must not
allow a user to register as `ADMIN`.

## 1.1 Explicitly out of scope

The following are owned by other team members, but this module must
expose integration points for them:

-   Nearest-captain discovery, offer dispatch, offer countdown and
    atomic captain assignment: Member 1.
-   Rider map, route drawing, map search and live tracking UI: Member 3.
-   Captain UI, admin UI, captain approval screens and admin live map:
    Member 4.

Do not duplicate dispatch logic or create a second Captain model. The
shared `User` and `Ride` contracts must be agreed with the team before
implementation.

------------------------------------------------------------------------

# 2. Technology Stack

  --------------------------------------------------------------------------
  Layer                   Technology                 Usage
  ----------------------- -------------------------- -----------------------
  Runtime                 Node.js (LTS)              JavaScript server
                                                     runtime

  Backend framework       Express.js                 REST API routing and
                                                     middleware

  Database                MongoDB Atlas              Persistent application
                                                     data

  ODM                     Mongoose                   Schemas, validation,
                                                     queries and
                                                     transactions

  Authentication          JSON Web Token             Signed access tokens
                          (`jsonwebtoken`)           

  Password security       `bcrypt` / `bcryptjs`      Password hashing and
                                                     comparison

  Validation              Zod                        Validate request bodies
                                                     and parameters

  Security headers        Helmet                     HTTP security headers

  CORS                    `cors`                     Restrict frontend
                                                     origins

  Rate limiting           `express-rate-limit`       Protect login/register
                                                     endpoints

  Sanitization            `express-mongo-sanitize`   Reduce NoSQL injection
                                                     risk

  Configuration           `dotenv`                   Environment variables

  API testing             Postman                    REST API verification

  Real-time integration   Socket.io (team server     Emit ride status
                          instance)                  updates when integrated

  Version control         Git + GitHub               Feature branch and pull
                                                     request
  --------------------------------------------------------------------------

Use compatible stable package versions. Do not add Redis or a real
payment gateway for the initial P0 implementation. Wallet/payment can be
a clearly labelled academic mock.

## 2.1 Installation dependencies

Install in the backend project (coordinate with the team to avoid
duplicate package manifests):

``` bash
npm install express mongoose bcrypt jsonwebtoken dotenv zod
npm install helmet cors express-rate-limit express-mongo-sanitize
npm install socket.io
npm install -D nodemon
```

If the team already has these packages, reuse them rather than
installing duplicates.

------------------------------------------------------------------------

# 3. Architecture

Use a layered architecture:

``` text
Client applications (Rider / Captain / Admin)
                  |
                  | HTTPS JSON requests
                  v
            Express API
                  |
        +---------+----------+
        |                    |
   Middleware             Routes
        |                    |
  - authenticate         - auth.routes
  - authorizeRole        - ride.routes
  - validate             - fare.routes
        |                    |
        +---------+----------+
                  |
              Controllers
                  |
       (HTTP request/response only)
                  |
               Services
       +----------+-----------+
       |          |           |
    Auth       Ride         Fare
   Service    Service      Service
       |          |           |
       |       Ledger       Settings
       |       Service      lookup
       +----------+-----------+
                  |
               Models
                  |
               MongoDB
```

### Layer responsibilities

**Routes** - Define HTTP method and URL. - Attach authentication, role
and validation middleware. - Call the relevant controller.

**Middleware** - Verify JWT. - Enforce roles. - Validate input. - Apply
security and rate limiting.

**Controllers** - Read validated request data. - Call services. - Return
a consistent HTTP response. - Do not contain business rules or database
transaction logic.

**Services** - Contain business rules. - Coordinate multiple models. -
Enforce legal ride transitions. - Perform database transactions for
money movement and ride completion.

**Models** - Define MongoDB schema, indexes, defaults and constraints.

**Utilities** - Small reusable helpers such as OTP generation, hashing
and response helpers.

------------------------------------------------------------------------

# 4. Shared Team Contracts --- Must Agree Before Coding

The team is developing modules independently and integrating later.
These contracts are essential to avoid incompatible schemas.

## 4.1 Common conventions

-   API prefix: `/api/v1`
-   JSON request and response bodies.
-   IDs are MongoDB ObjectIds represented as strings in JSON.
-   Coordinates use GeoJSON `[longitude, latitude]`, not
    `[latitude, longitude]`.
-   Money is stored as integer paise, never floating-point rupees.
-   Dates are stored as UTC dates.
-   Role values are uppercase: `RIDER`, `CAPTAIN`, `ADMIN`.
-   Ride statuses are uppercase and exactly as listed in this document.
-   Authenticated routes use `Authorization: Bearer <accessToken>`.

## 4.2 Ride status contract

``` text
REQUESTED -> ACCEPTED -> ARRIVED -> STARTED -> COMPLETED
     |           |          |
     +-----------+----------+----> CANCELLED
```

Only these transitions are permitted:

  -----------------------------------------------------------------------
  Current status          Next status             Actor
  ----------------------- ----------------------- -----------------------
  `REQUESTED`             `ACCEPTED`              Dispatch service /
                                                  assigned Captain

  `REQUESTED`             `CANCELLED`             Rider

  `ACCEPTED`              `ARRIVED`               Assigned Captain

  `ACCEPTED`              `CANCELLED`             Rider or Captain,
                                                  subject to rules

  `ARRIVED`               `STARTED`               Assigned Captain with
                                                  valid OTP

  `ARRIVED`               `CANCELLED`             Only if team policy
                                                  permits; document
                                                  decision

  `STARTED`               `COMPLETED`             Assigned Captain
  -----------------------------------------------------------------------

A completed or cancelled ride is terminal and cannot transition again.

**Important ownership boundary:** Member 1 owns dispatch and captain
matching. Member 1 must notify Member 2's ride service or call the
agreed acceptance operation when a captain accepts. Both teams must
agree who owns the atomic captain/ride assignment transaction. Do not
implement competing assignment logic in two services.

## 4.3 User contract

`User` is the canonical identity collection. Member 4 and Member 1 must
reference its `_id`; they must not create separate user identity
collections.

Minimum fields:

``` js
{
  _id,
  name,
  phone,
  email,
  passwordHash,
  role: "RIDER" | "CAPTAIN" | "ADMIN",
  isActive,
  rating: { avg, count },
  createdAt,
  updatedAt
}
```

Email and phone uniqueness rules must be agreed by the team. At least
one login identifier must be required. Do not return `passwordHash` in
API responses.

Captain-specific vehicle, location, approval and availability data
should remain in the shared `Captain` model owned/maintained by the
appropriate team member. Authentication identifies the captain through
the linked `User` ID.

## 4.4 Ride contract

Minimum shared ride shape:

``` js
{
  _id,
  riderId,
  captainId, // null until assigned
  pickup: {
    address,
    point: { type: "Point", coordinates: [lng, lat] }
  },
  drop: {
    address,
    point: { type: "Point", coordinates: [lng, lat] }
  },
  route: {
    polyline,
    distanceM,
    durationS
  },
  status,
  estimateId,
  otpHash,
  otpAttempts,
  otpExpiresAt,
  fare: {
    basePaise,
    distancePaise,
    timePaise,
    surgeMultiplier,
    totalPaise,
    captainSharePaise,
    platformFeePaise
  },
  paymentMethod: "WALLET" | "CASH",
  paymentStatus: "PENDING" | "PAID" | "CASH_DUE" | "REFUNDED",
  timestamps: {
    requestedAt,
    acceptedAt,
    arrivedAt,
    startedAt,
    completedAt,
    cancelledAt
  },
  cancelledBy,
  cancelReason,
  actualDistanceM,
  actualDurationS,
  createdAt,
  updatedAt
}
```

The team may adjust optional fields, but must preserve field meaning,
IDs, enum values and ownership.

------------------------------------------------------------------------

# 5. Folder Structure

Create or maintain the following structure under `server/src`. If the
team has already established a different root structure, preserve the
team's convention and place these files in equivalent locations.

``` text
server/
└── src/
    ├── config/
    │   └── db.js
    ├── models/
    │   ├── User.js
    │   ├── Ride.js
    │   ├── Estimate.js
    │   ├── Transaction.js
    │   └── Settings.js
    ├── controllers/
    │   ├── auth.controller.js
    │   ├── ride.controller.js
    │   ├── fare.controller.js
    │   └── wallet.controller.js
    ├── services/
    │   ├── auth.service.js
    │   ├── ride.service.js
    │   ├── fare.service.js
    │   └── ledger.service.js
    ├── routes/
    │   ├── auth.routes.js
    │   ├── ride.routes.js
    │   ├── fare.routes.js
    │   └── wallet.routes.js
    ├── middleware/
    │   ├── auth.middleware.js
    │   ├── role.middleware.js
    │   ├── validate.middleware.js
    │   └── error.middleware.js
    ├── validators/
    │   ├── auth.validator.js
    │   ├── ride.validator.js
    │   └── fare.validator.js
    ├── utils/
    │   ├── otp.js
    │   ├── money.js
    │   └── ApiError.js
    ├── app.js
    └── server.js
```

Do not create empty placeholder files for every feature at once.
Implement and test one vertical slice at a time.

------------------------------------------------------------------------

# 6. Environment Configuration

Use `dotenv`. Never commit `.env`.

Example `server/.env.example`:

``` env
PORT=5000
NODE_ENV=development
MONGO_URI=mongodb_connection_string
JWT_ACCESS_SECRET=replace_with_long_random_secret
JWT_ACCESS_EXPIRES_IN=1d
CLIENT_URL=http://localhost:5173
BCRYPT_SALT_ROUNDS=12
OTP_TTL_MINUTES=5
MIN_FARE_PAISE=3000
```

Use a strong random JWT secret in local `.env`. Never put real
credentials in GitHub, screenshots, prompts or logs.

MongoDB transactions require a replica set. MongoDB Atlas supports this.
If local MongoDB is used, configure a replica set before relying on
multi-document transactions.

------------------------------------------------------------------------

# 7. Database Models

Use Mongoose schemas with timestamps and explicit validation. Add
indexes where noted.

## 7.1 User.js

Purpose: shared authentication identity for Rider, Captain and Admin.

Fields: - `name`: required string. - `email`: normalized lowercase;
unique if provided. - `phone`: normalized string; unique if provided. -
`passwordHash`: required string, `select: false`. - `role`: enum
`RIDER`, `CAPTAIN`, `ADMIN`; required. - `isActive`: boolean, default
true. - `rating.avg`: number, default 0. - `rating.count`: number,
default 0.

Rules: - Never store plaintext passwords. - Never allow public
registration with role `ADMIN`. - Exclude password hash from serialized
responses. - Add unique indexes for email/phone as appropriate; handle
duplicate-key errors.

## 7.2 Ride.js

Purpose: persist ride state and financial snapshot.

Include the shared Ride contract in Section 4.4.

Indexes: - `{ riderId: 1, createdAt: -1 }` -
`{ captainId: 1, createdAt: -1 }` - `{ status: 1, createdAt: -1 }`

Rules: - `riderId` is required. - `captainId` may be null until dispatch
assignment. - Validate status enum. - Store OTP hash only, never
plaintext OTP. - Store monetary values as integer paise. - Do not trust
fare totals supplied by a browser.

## 7.3 Estimate.js

Purpose: store server-generated fare estimates for booking and fare
locking.

Fields: - `riderId` - `pickup` - `drop` - `route.polyline` -
`route.distanceM` - `route.durationS` - `fare.basePaise` -
`fare.distancePaise` - `fare.timePaise` - `fare.surgeMultiplier` -
`fare.totalPaise` - `expiresAt`

Indexes: - `{ riderId: 1, createdAt: -1 }` - TTL index on `expiresAt`
with `expireAfterSeconds: 0`.

Rules: - Estimate expires after 5 minutes. - Booking must reference a
valid, unexpired estimate belonging to the authenticated rider. - Server
recalculates or validates all fare inputs; never accept a
client-calculated total.

## 7.4 Transaction.js

Purpose: immutable ledger of all wallet and ride-related money movement.

Fields: - `userId` - `rideId` (nullable for top-ups) - `type`: `TOPUP`,
`RIDE_PAYMENT`, `CAPTAIN_EARNING`, `PLATFORM_FEE`, `CANCEL_FEE`,
`REFUND` - `direction`: `CREDIT` or `DEBIT` - `amountPaise`: positive
integer - `balanceAfterPaise`: integer - `reference`: unique
idempotency/reference key - `description` - `createdAt`

Indexes: - `{ userId: 1, createdAt: -1 }` - Unique index on `reference`
where present.

Ledger records should be append-only. Do not edit or delete a posted
transaction to correct a balance; create a compensating
refund/adjustment entry.

## 7.5 Settings.js

Purpose: admin-configurable pricing.

Suggested fields: - `baseFarePaise` - `perKmPaise` - `perMinutePaise` -
`minFarePaise` - `captainSharePct` (default 80) - `surgeCap` (default
2.0) - `cancelFeePaise` (sample ₹20 = 2000 paise) - `currency` (default
`INR`)

Keep one active settings document. Seed sensible sample values from the
problem statement: - Base fare: ₹20 - Per km: ₹8 - Per minute: ₹1.25 -
Minimum fare: ₹30 - Captain share: 80% - Surge cap: 2.0x

Convert rupees to paise at configuration boundaries. Store calculations
as integer paise.

------------------------------------------------------------------------

# 8. Authentication and Authorization

## 8.1 Registration

Endpoint:

`POST /api/v1/auth/register`

Allowed public roles: - `RIDER` - `CAPTAIN`

Request example:

``` json
{
  "name": "Demo Rider",
  "email": "rider@example.com",
  "phone": "9876543210",
  "password": "StrongPassword123",
  "role": "RIDER"
}
```

Implementation: 1. Validate request using Zod. 2. Normalize email and
phone. 3. Check for an existing account. 4. Reject `ADMIN` role in
public registration. 5. Hash password with bcrypt (12 salt rounds by
default). 6. Create User. 7. For a Captain, captain onboarding/approval
is handled by the captain workflow; do not mark the captain approved
here. 8. Sign access JWT. 9. Return safe user fields and token.

Response example:

``` json
{
  "success": true,
  "data": {
    "user": {
      "id": "USER_OBJECT_ID",
      "name": "Demo Rider",
      "email": "rider@example.com",
      "role": "RIDER"
    },
    "accessToken": "JWT"
  }
}
```

## 8.2 Login

Endpoint:

`POST /api/v1/auth/login`

Request:

``` json
{
  "identifier": "rider@example.com",
  "password": "StrongPassword123"
}
```

`identifier` may be email or phone.

Implementation: 1. Validate request. 2. Find user by normalized email or
phone and explicitly select passwordHash. 3. Reject inactive users. 4.
Compare password using bcrypt. 5. Return generic invalid-credentials
error (do not reveal whether email/phone exists). 6. Sign JWT containing
`sub` (user ID) and `role`. 7. Return safe user fields and access token.

## 8.3 JWT

Use `jsonwebtoken`.

Payload:

``` js
{
  sub: user._id.toString(),
  role: user.role
}
```

Sign with `JWT_ACCESS_SECRET` and configured expiry. Verify signature
and expiry on protected routes. Never accept a user ID or role supplied
in the request body as proof of identity.

## 8.4 Authentication middleware

`auth.middleware.js`: - Read `Authorization: Bearer <token>`. - Reject
missing/malformed token with HTTP 401. - Verify JWT. - Load current user
from database or validate active account state. - Attach a minimal
identity to `req.user`:

``` js
req.user = {
  id: decoded.sub,
  role: decoded.role
};
```

-   Reject inactive or deleted users.
-   Do not expose token or password hash in logs.

## 8.5 Role middleware

`role.middleware.js` should export a reusable function:

``` js
authorizeRoles("RIDER")
authorizeRoles("CAPTAIN")
authorizeRoles("ADMIN")
```

Return HTTP 403 when authenticated user has insufficient role.

Important: - Rider can create/cancel their own ride and view their own
history. - Captain can update only rides assigned to them. - Admin-only
pricing settings are not part of public endpoints. - A role check is not
enough: ownership checks must also be performed in the service.

## 8.6 Security

-   bcrypt password hashing.
-   JWT secret only in environment variables.
-   Rate limit login and registration.
-   Helmet and strict CORS.
-   Zod validation on every body/parameter.
-   Sanitize user input.
-   Use generic login errors.
-   Do not return stack traces in production.
-   Do not allow mass assignment: explicitly map accepted request
    fields.

------------------------------------------------------------------------

# 9. Fare Calculation Service

File: `services/fare.service.js`

## 9.1 Required formula

Problem-statement formula:

``` text
fare = max(minFare, round((baseFare + perKm * km + perMin * minutes) * surge))
```

Implement in integer paise. Convert route distance metres to kilometres
and duration seconds to minutes.

Conceptual implementation:

``` js
const distanceKm = distanceM / 1000;
const durationMin = durationS / 60;

const rawPaise =
  settings.baseFarePaise +
  settings.perKmPaise * distanceKm +
  settings.perMinutePaise * durationMin;

const totalPaise = Math.max(
  settings.minFarePaise,
  Math.round(rawPaise * surgeMultiplier)
);
```

Use a documented rounding rule. Do not calculate or store money in
floating-point rupees.

## 9.2 Fare estimate endpoint

`POST /api/v1/fares/estimate`

Access: `RIDER`

Request:

``` json
{
  "pickup": {
    "address": "GLA University Gate",
    "lat": 27.4924,
    "lng": 77.6737
  },
  "drop": {
    "address": "Mathura Junction",
    "lat": 27.4920,
    "lng": 77.6730
  }
}
```

The example coordinates are illustrative. The frontend or routing
integration must provide real coordinates and route information.

Architecture: 1. Validate pickup/drop coordinates and address. 2. Obtain
route distance and duration from the agreed routing service (OSRM/ORS
integration may be provided by Member 3 or another shared service). 3.
Fetch active Settings. 4. Obtain surge multiplier from the agreed surge
service; default to 1.0 if surge is not enabled. 5. Calculate fare. 6.
Persist Estimate with 5-minute expiry. 7. Return route, fare breakdown
and `estimateId`.

Response:

``` json
{
  "success": true,
  "data": {
    "estimateId": "ESTIMATE_ID",
    "distanceM": 14200,
    "durationS": 1620,
    "fare": {
      "basePaise": 2000,
      "distancePaise": 11360,
      "timePaise": 3375,
      "surgeMultiplier": 1,
      "totalPaise": 16700,
      "currency": "INR"
    },
    "expiresAt": "ISO_DATE"
  }
}
```

The sample breakdown follows the PDF's example. The total is rounded to
the nearest rupee according to the sample pricing rule.

## 9.3 Fare lock

When a ride is booked, store a snapshot of the estimate and pricing
components on the Ride.

At completion:

``` text
variation = abs(actualDistanceKm - estimatedDistanceKm) / estimatedDistanceKm

if variation <= 0.20:
    finalFare = lockedEstimatedFare
else:
    finalFare = recalculate using actual distance and duration
```

The PDF defines the 20% distance variation rule. Apply it consistently
and document whether duration changes also trigger recalculation; do not
silently invent a different policy.

Never trust a final fare sent by the client.

## 9.4 Captain and platform split

``` text
captainShare = round(finalFare * captainSharePct / 100)
platformFee = finalFare - captainShare
```

Use integer paise and ensure:

`captainSharePaise + platformFeePaise === finalFarePaise`

------------------------------------------------------------------------

# 10. Ride Management Service

File: `services/ride.service.js`

The service is the single place where legal ride transitions are
enforced.

## 10.1 Create ride

Endpoint:

`POST /api/v1/rides`

Access: `RIDER`

Request:

``` json
{
  "estimateId": "ESTIMATE_OBJECT_ID",
  "paymentMethod": "WALLET"
}
```

Implementation: 1. Get rider ID from `req.user`, never from the request
body. 2. Find estimate by ID and authenticated rider ID. 3. Reject
missing or expired estimate. 4. Validate payment method (`WALLET` or
`CASH`). 5. Create Ride with copied pickup, drop, route and fare
snapshot. 6. Set status `REQUESTED`. 7. Set `requestedAt`. 8. Return
ride. 9. Notify dispatch integration so Member 1 can find and offer the
ride to captains.

Do not assign a captain in this service unless the team explicitly
agrees that this service owns assignment. Dispatch is Member 1's
responsibility.

## 10.2 Accept integration

Member 1 owns offer selection and captain matching. Agree on one
internal operation or event contract, for example:

``` js
rideService.confirmCaptainAssignment({
  rideId,
  captainId
});
```

This operation must: - Confirm ride is still `REQUESTED`. - Confirm
captain is eligible/free through the shared Captain/dispatch contract. -
Set captain and status to `ACCEPTED`. - Set `acceptedAt`. - Be protected
against duplicate acceptance. - Use the transaction/atomicity boundary
agreed with Member 1.

Do not implement a second independent offer loop.

## 10.3 Mark arrived

Endpoint:

`POST /api/v1/rides/:id/arrived`

Access: assigned `CAPTAIN`.

Rules: - Ride must be `ACCEPTED`. - `req.user.id` must equal
`ride.captainId`. - Change status to `ARRIVED`. - Set `arrivedAt`. -
Generate OTP securely and store only its hash and expiry. - Return/send
the plaintext OTP only to the rider through the authenticated rider
channel. Never return it to the captain response.

## 10.4 Start ride with OTP

Endpoint:

`POST /api/v1/rides/:id/start`

Access: assigned `CAPTAIN`.

Request:

``` json
{
  "otp": "4821"
}
```

Rules: - Ride must be `ARRIVED`. - Caller must be assigned captain. -
OTP must not be expired. - Compare supplied OTP against stored hash. -
Maximum five failed attempts. - Increment attempts atomically. - On
success, set status `STARTED`, set `startedAt`, and invalidate/remove
OTP hash. - If incorrect, return an appropriate 400 error. - If attempts
exhausted, reject further attempts and leave ride in `ARRIVED` for
support/manual handling.

## 10.5 Complete ride

Endpoint:

`POST /api/v1/rides/:id/complete`

Access: assigned `CAPTAIN`.

Request:

``` json
{
  "actualDistanceM": 14600,
  "actualDurationS": 1700
}
```

Rules: - Ride must be `STARTED`. - Caller must be assigned captain. -
Validate positive, reasonable actual distance/duration. - Apply fare
lock. - Compute final fare, captain share and platform fee on server. -
Charge wallet or mark cash-due according to payment method. - Record
ledger entries. - Set status `COMPLETED`, payment status and completion
timestamp. - Perform all related database writes in a MongoDB
transaction. - Make operation idempotent: repeated completion request
must not charge twice.

If wallet funds are insufficient at completion, follow the
problem-statement fallback: mark `CASH_DUE` and flag the rider account
rather than silently losing the ride completion.

## 10.6 Cancel ride

Endpoint:

`POST /api/v1/rides/:id/cancel`

Access: ride participant (rider or assigned captain), subject to role
and policy.

Request:

``` json
{
  "reason": "Changed my plans"
}
```

Rules: - Only a participant may cancel. - Terminal rides cannot be
cancelled. - Rider cancellation more than 2 minutes after `ACCEPTED`
incurs the sample ₹20 cancellation fee credited to captain. - Record
`cancelledBy`, `cancelReason`, `cancelledAt`. - If captain cancels after
acceptance, update cancellation statistics and coordinate redispatch
with Member 1 if that feature is implemented. - Use a transaction for
any cancellation fee ledger movement.

The PDF identifies captain cancellation redispatch as P1; do not make it
a dependency for the P0 ride lifecycle.

------------------------------------------------------------------------

# 11. OTP Utility

File: `utils/otp.js`

Requirements: - Generate a cryptographically secure four-digit numeric
OTP using Node's `crypto` module. - Do not use `Math.random()` for
security-sensitive OTP generation. - Hash OTP using a cryptographic
hash/HMAC or a suitable password-hashing method. - Store only the hash,
expiry and attempt count. - Compare safely. - Never log OTP in
production. - Never send OTP to the captain. - Only expose OTP to the
rider through an authenticated, authorized response/event. - Expire
after the configured TTL (default 5 minutes).

For an academic demo, the rider UI may display the OTP. Clearly label it
as a demo mechanism; do not pretend an SMS provider is connected if it
is not.

------------------------------------------------------------------------

# 12. Wallet and Ledger

File: `services/ledger.service.js`

The ledger is the source of truth for money movements.

## 12.1 Payment methods

-   `WALLET`: debit rider wallet and credit captain earnings/platform
    accounting.
-   `CASH`: record cash-due/collection status and calculate
    captain/platform split for reporting; do not falsely claim online
    wallet payment occurred.

For a mock wallet, top-up is simulated and must be labelled as test/demo
money.

## 12.2 Ledger entries

At successful wallet-paid ride completion, create: 1. Rider
`RIDE_PAYMENT` debit. 2. Captain `CAPTAIN_EARNING` credit. 3. Platform
`PLATFORM_FEE` credit/accounting entry.

For a cash ride, record the payment method and cash
settlement/accounting entries according to the team's chosen ledger
model. Avoid debiting the rider wallet.

At cancellation: - If cancellation fee applies, record rider debit and
captain credit (or the agreed cash-due representation).

At refund: - Create a `REFUND` entry; do not delete original payment
entries.

## 12.3 Atomicity and idempotency

Use MongoDB sessions and `withTransaction` for multi-document financial
changes.

For ride completion: - Ensure the ride is still `STARTED`. - Ensure
payment has not already been posted. - Update wallet/accounting balances
and create ledger entries in the same transaction. - Change ride status
to `COMPLETED` in the same transaction. - Use unique transaction
references such as `ride:<rideId>:rider-debit` to prevent duplicate
posting.

MongoDB transactions require Atlas/replica-set deployment.

## 12.4 Wallet balance storage

If the team chooses a dedicated Wallet model, coordinate it with Member
1/Member 4 and add it to the agreed schema contract. If no Wallet
collection is used, maintain balances through a canonical
wallet/accounting document. Do not calculate balance by trusting
frontend state.

A Wallet model may contain:

``` js
{
  userId,
  balancePaise,
  updatedAt
}
```

Use one canonical balance implementation across the team. Never maintain
separate, conflicting balances in User and Wallet documents.

------------------------------------------------------------------------

# 13. API Specification

All endpoints use `/api/v1`.

Success response:

``` json
{
  "success": true,
  "data": {},
  "message": "Optional message"
}
```

Error response:

``` json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable explanation"
  }
}
```

## 13.1 Authentication

  Method   Endpoint           Access          Purpose
  -------- ------------------ --------------- -----------------------------
  POST     `/auth/register`   Public          Register Rider/Captain
  POST     `/auth/login`      Public          Login and issue JWT
  GET      `/auth/me`         Authenticated   Current user's safe profile

## 13.2 Fare

  Method   Endpoint            Access   Purpose
  -------- ------------------- -------- -----------------------------
  POST     `/fares/estimate`   Rider    Calculate and save estimate

## 13.3 Rides

  -------------------------------------------------------------------------------
  Method            Endpoint                Access              Purpose
  ----------------- ----------------------- ------------------- -----------------
  POST              `/rides`                Rider               Create requested
                                                                ride

  GET               `/rides/:id`            Ride                Get ride details
                                            participant/Admin   

  POST              `/rides/:id/arrived`    Assigned Captain    Mark arrived and
                                                                create OTP

  POST              `/rides/:id/start`      Assigned Captain    Verify OTP and
                                                                start

  POST              `/rides/:id/complete`   Assigned Captain    Complete and
                                                                settle ride

  POST              `/rides/:id/cancel`     Authorized          Cancel ride
                                            participant         

  GET               `/rides/history/me`     Authenticated       Current user's
                                                                ride history
  -------------------------------------------------------------------------------

The dispatch acceptance endpoint is owned by Member 1 or must be
explicitly agreed as a shared internal operation. Do not create a
competing public accept endpoint without team agreement.

## 13.4 Wallet and transactions

  ------------------------------------------------------------------------------
  Method            Endpoint                 Access            Purpose
  ----------------- ------------------------ ----------------- -----------------
  GET               `/wallet`                Authenticated     Get own wallet
                                                               balance

  POST              `/wallet/topup`          Rider (mock only) Add demo funds

  GET               `/wallet/transactions`   Authenticated     Get own ledger
                                                               history
  ------------------------------------------------------------------------------

For every endpoint, enforce ownership using the authenticated user ID.
Admin access should be explicitly defined rather than assumed.

------------------------------------------------------------------------

# 14. Socket.io Integration

The team shares one Socket.io server instance. Member 2 must not create
a separate Socket.io server.

Relevant ride events:

  ------------------------------------------------------------------------------------------------
  Event             Direction         Payload                                    Purpose
  ----------------- ----------------- ------------------------------------------ -----------------
  `ride:update`     Server → Rider    `{ rideId, status, timestamps }`           Notify status
                    and assigned                                                 changes
                    Captain                                                      

  `ride:otp`        Server → Rider    `{ rideId, otp, expiresAt }`               Deliver demo OTP
                    only                                                         to rider

  `ride:payment`    Server →          `{ rideId, paymentStatus, amountPaise }`   Payment result
                    Rider/Captain                                                
  ------------------------------------------------------------------------------------------------

Security: - Authenticate socket handshake using JWT. - Join users to
server-controlled rooms such as `user:<userId>` and `ride:<rideId>`. -
Verify ride participation before joining a ride room. - Never trust a
client-provided room name or user ID. - Never broadcast OTP to a captain
or public room. - Emit only after successful database state change.

If socket integration is not available during independent development,
implement service-level event hooks behind a small interface and connect
them during integration.

------------------------------------------------------------------------

# 15. Validation and Business Rules

Use Zod validators for every external request.

Validate: - Email format and normalization. - Password minimum length
and reasonable maximum. - Role enum. - ObjectId format. - OTP exactly
four digits. - Payment method enum. - Positive distance/duration. -
Coordinates within latitude/longitude ranges. - Pagination bounds. -
Currency amounts as safe integers in paise.

Business rules: 1. Rider can only create rides as the authenticated
rider. 2. A captain can only modify rides assigned to them. 3. Only
approved captains may be assigned/go online (approval check belongs to
shared Captain contract). 4. Ride transitions must be legal. 5.
Completed/cancelled rides are terminal. 6. Fare is calculated on the
server. 7. Estimate expires after 5 minutes. 8. Fare lock threshold is
20% distance variation. 9. OTP expires and permits at most five failed
attempts. 10. Wallet balance cannot be negative unless the team
explicitly implements a cash-due fallback. 11. Every money movement
creates ledger entries. 12. Completion/payment must be idempotent. 13.
Money uses integer paise. 14. All ownership checks occur on the backend.

------------------------------------------------------------------------

# 16. Error Handling

Use central Express error middleware.

Expected status codes: - `400` --- invalid input or illegal
transition. - `401` --- missing/invalid authentication. - `403` --- role
or ownership forbidden. - `404` --- ride/user/estimate not found. -
`409` --- duplicate request, expired estimate/offer, already
transitioned, insufficient conflict or duplicate payment. - `429` ---
rate limit exceeded. - `500` --- unexpected server error.

Example error codes: - `INVALID_CREDENTIALS` -
`EMAIL_OR_PHONE_ALREADY_EXISTS` - `FORBIDDEN_ROLE` -
`INVALID_RIDE_TRANSITION` - `RIDE_NOT_FOUND` - `NOT_RIDE_PARTICIPANT` -
`ESTIMATE_EXPIRED` - `OTP_INVALID` - `OTP_EXPIRED` -
`OTP_ATTEMPTS_EXCEEDED` - `INSUFFICIENT_WALLET_BALANCE` -
`PAYMENT_ALREADY_PROCESSED`

Do not send raw stack traces or MongoDB internals to clients.

------------------------------------------------------------------------

# 17. Implementation Plan --- Build in This Order

Implement one vertical slice at a time. Keep the server runnable after
each stage.

## Stage 0 --- Confirm team contracts

-   Confirm common User schema and role enums.
-   Confirm Ride schema/status enums with Member 1.
-   Confirm Captain model ownership and `captainId` reference.
-   Confirm API prefix and response shape.
-   Confirm who owns captain assignment transaction.
-   Confirm shared Socket.io instance and event names.

**Exit condition:** Team has agreed schema/API contract in writing.

## Stage 1 --- Backend foundation

-   Create/confirm Express app.
-   Connect MongoDB.
-   Configure dotenv.
-   Add central error handler.
-   Add security middleware.
-   Add `/api/v1` route mounting.

**Exit condition:** Server starts and connects to MongoDB.

## Stage 2 --- Authentication

-   Create User model.
-   Implement register/login/me.
-   Implement bcrypt hashing.
-   Implement JWT signing/verification.
-   Implement role middleware.
-   Add rate limiting and Zod validation.

**Exit condition:** Rider and Captain can register/login; protected
endpoint rejects invalid tokens.

## Stage 3 --- Models and fare estimate

-   Implement Settings, Estimate and Ride models.
-   Implement fare service.
-   Implement estimate endpoint.
-   Store estimate with five-minute expiry.

**Exit condition:** Postman can request an estimate and receive a saved
estimate ID and fare breakdown.

## Stage 4 --- Ride lifecycle

-   Implement ride creation from a valid estimate.
-   Implement transition helper.
-   Implement arrival.
-   Implement OTP generation and verification.
-   Implement completion.
-   Implement cancellation.

**Exit condition:** A test ride can move through every legal state;
illegal transitions are rejected.

## Stage 5 --- Ledger and payment

-   Implement wallet balance model/contract.
-   Implement mock top-up.
-   Implement ledger entries.
-   Implement wallet payment and cash-due behavior.
-   Implement captain/platform split.
-   Use MongoDB transactions and idempotency.

**Exit condition:** A completed wallet ride creates exactly one rider
debit, captain credit and platform fee entry.

## Stage 6 --- Integration and tests

-   Connect Member 1's captain assignment.
-   Connect Member 3's fare/map request contract.
-   Connect Member 4's login roles and captain earnings display.
-   Connect shared Socket.io events.
-   Run end-to-end test cases.

**Exit condition:** The complete team ride flow works without schema or
event mismatches.

------------------------------------------------------------------------

# 18. Testing Plan

Use Postman for API tests and automated tests if the team has a test
framework configured.

## Authentication tests

-   Rider registration succeeds.
-   Captain registration succeeds.
-   Public Admin registration is rejected.
-   Duplicate email/phone is rejected.
-   Password is stored as a hash.
-   Correct login succeeds.
-   Incorrect login fails with generic error.
-   Missing/expired JWT returns 401.
-   Wrong role returns 403.

## Ride tests

-   Rider creates ride from own valid estimate.
-   Rider cannot use another rider's estimate.
-   Expired estimate is rejected.
-   Ride starts in `REQUESTED`.
-   Only assigned captain can mark `ARRIVED`.
-   Invalid transition is rejected.
-   Rider cannot access another rider's private ride.
-   Completed/cancelled ride cannot transition again.

## OTP tests

-   OTP is four digits.
-   Only hash is persisted.
-   Correct OTP starts ride.
-   Wrong OTP increments attempts.
-   Fifth failed attempt locks further attempts.
-   Expired OTP is rejected.
-   OTP is not sent to captain.

## Fare tests

-   Fare formula produces expected result.
-   Minimum fare is enforced.
-   Surge multiplier is applied.
-   20% distance variation retains locked fare.
-   More than 20% variation recalculates fare.
-   Client-supplied fare is ignored.
-   Captain + platform shares equal final fare.

## Wallet/ledger tests

-   Top-up increases balance and creates ledger entry.
-   Wallet payment decreases rider balance.
-   Captain share and platform fee are correct.
-   Insufficient wallet follows cash-due fallback.
-   Repeated completion does not double-charge.
-   Transaction failure rolls back all related writes.
-   Ledger records are not edited/deleted.

## Concurrency tests

-   Two completion requests for the same ride do not double-charge.
-   Two OTP submissions cannot both cause conflicting state changes.
-   Repeated cancel requests do not create duplicate cancellation fees.
-   Duplicate ledger reference is rejected.

------------------------------------------------------------------------

# 19. Definition of Done

Member 2's module is complete only when:

-   [ ] Rider and Captain signup/login work.
-   [ ] Passwords are bcrypt-hashed.
-   [ ] JWT authentication works.
-   [ ] Role middleware works.
-   [ ] Public Admin signup is blocked.
-   [ ] User, Ride, Estimate, Transaction and Settings models exist.
-   [ ] Fare estimate endpoint works.
-   [ ] Fare lock is implemented.
-   [ ] Ride creation works.
-   [ ] Legal ride state transitions are enforced.
-   [ ] OTP is securely generated, hashed, expired and verified.
-   [ ] Five-attempt limit works.
-   [ ] Wallet/mock payment works.
-   [ ] Transaction ledger records all money movements.
-   [ ] Captain/platform split is correct.
-   [ ] Completion/payment is atomic and idempotent.
-   [ ] Cancellation fee rules work.
-   [ ] API ownership and role checks work.
-   [ ] Postman collection is prepared.
-   [ ] No secrets are committed.
-   [ ] Every feature has meaningful Git commits.
-   [ ] Member can explain every implemented component in the viva.

------------------------------------------------------------------------

# 20. Instructions for Antigravity

Treat this document as the implementation specification.

## Mandatory coding-agent rules

1.  First inspect the existing repository, package files, folder
    structure and current code. Do not overwrite existing working files
    blindly.
2.  Identify the existing Express entry point, MongoDB connection,
    Socket.io initialization and shared models.
3.  If the team already has a shared User, Captain or Ride model,
    inspect and extend it only after checking the team contract. Do not
    create duplicate models.
4.  Implement only Member 2's scope described here.
5.  Do not implement Member 1's dispatch algorithm, Member 3's map UI or
    Member 4's dashboard UI.
6.  Use the exact role, status, transaction and payment enums in this
    document unless the team has explicitly agreed to a shared
    alternative.
7.  Use controllers for HTTP handling and services for business logic.
8.  Use Zod validation for external request data.
9.  Use integer paise for all financial calculations and storage.
10. Use MongoDB transactions for multi-document payment/completion
    operations.
11. Enforce ownership and authorization on the backend.
12. Never expose password hashes, OTP hashes, JWT secrets or raw stack
    traces.
13. Do not fake database persistence with in-memory arrays.
14. Do not claim a feature works until it has been run and tested.
15. Do not install unnecessary packages or create redundant
    abstractions.
16. Keep code readable and explain non-obvious logic with concise
    comments.
17. After each stage, run the server and relevant tests; fix errors
    before continuing.
18. Update `.env.example`, API documentation and Postman collection as
    the implementation evolves.
19. Do not commit `.env` or secrets.
20. If a required shared contract is missing or contradictory, stop and
    report the exact question instead of inventing a competing contract.

## Required agent workflow

**First response:** Inspect the repository and report: - Existing
project structure. - Existing backend entry point. - Existing
dependencies. - Existing database connection. - Existing shared models
and routes. - Missing environment variables. - Conflicts with this
specification.

Do not start a large implementation before reporting the inspection.

**Then implement in separate milestones:** 1. Foundation and database
connection (only if missing). 2. Authentication and authorization. 3.
Models and fare estimate. 4. Ride lifecycle and OTP. 5. Wallet, ledger
and payment. 6. Integration hooks and tests.

At the end of each milestone, report: - Files created/modified. - APIs
implemented. - Commands/tests run. - Test results. - Known
limitations. - Next milestone.

Do not silently skip failing tests. Do not move to the next milestone
while a critical test is failing.

------------------------------------------------------------------------

# 21. Viva Preparation --- Concepts Member 2 Must Explain

Be able to explain:

1.  Authentication vs authorization.
2.  How bcrypt password hashing works.
3.  JWT structure, signing and verification.
4.  Middleware execution in Express.
5.  Mongoose schema, validation and indexes.
6.  Ride state machine and legal transitions.
7.  Why OTP is hashed and expires.
8.  Why server-side fare calculation is necessary.
9.  Fare lock and 20% distance variation.
10. Integer paise vs floating-point rupees.
11. Transaction ledger and double-entry-style accounting concepts.
12. MongoDB sessions and transactions.
13. Idempotency and prevention of duplicate payments.
14. Race conditions during ride completion.
15. Role checks vs resource ownership checks.

**Final principle:** The backend is authoritative. The frontend may
request an action, but only the server validates permissions, ride
state, fare, OTP and money movement.
