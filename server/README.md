# Rapido-Lite Server — Member 2 Module

Backend module implementing **Authentication, Ride Management, Fare Calculation, OTP Verification, and Wallet/Ledger** according to `Member_2_Rapido_Lite_Engineering_Design.md`.

## Setup

1. Copy `.env.example` to `.env` inside `server/` and configure a MongoDB replica set / Atlas URI and strong secrets:
   - `MONGO_URI`
   - `JWT_ACCESS_SECRET`
   - `OTP_HMAC_SECRET`
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the server:
   ```bash
   npm run dev
   ```
4. Run automated tests (uses an in-memory MongoDB replica set via `mongodb-memory-server`):
   ```bash
   npm test
   ```

## API Endpoints (`/api/v1`)

- `GET /health`
- `POST /auth/register` (`RIDER`, `CAPTAIN`; `ADMIN` blocked)
- `POST /auth/login`
- `GET /auth/me`
- `POST /fares/estimate` (`RIDER`)
- `POST /rides` (`RIDER`)
- `GET /rides/history/me`
- `GET /rides/:id`
- `POST /rides/:id/arrived` (assigned `CAPTAIN`)
- `POST /rides/:id/start` (assigned `CAPTAIN`, 4-digit OTP, 5-attempt limit)
- `POST /rides/:id/complete` (assigned `CAPTAIN`, transactional & idempotent)
- `POST /rides/:id/cancel` (participant, >2 min post-acceptance ₹20 cancel fee)
- `GET /wallet`
- `POST /wallet/topup` (`RIDER`, demo/mock money)
- `GET /wallet/transactions`

## Team Integration Points

- **Member 1 (Dispatch):** Call `rideService.confirmCaptainAssignment({ rideId, captainId })` and subscribe to `dispatchRequested` via `socketHooks.subscribeHook(...)`.
- **Member 3 (Routing / Surge):** Plug OSRM/ORS route & surge providers via `fareService.configureFareProviders({ getRoute, getSurgeMultiplier })`.
- **Shared Socket.io Server:** Attach the team `io` instance via `socketHooks.attachSocketServer(io)` to broadcast `ride:update`, `ride:otp` (rider-only), and `ride:payment`.
