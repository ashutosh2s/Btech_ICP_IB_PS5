const jwt = require('jsonwebtoken');
const { env } = require('../config/env');
const { Ride } = require('../models/Ride');
const { User } = require('../models/User');

let ioInstance = null;
const eventSubscribers = {
  rideUpdate: new Set(),
  rideOtp: new Set(),
  ridePayment: new Set(),
  dispatchRequested: new Set()
};

/**
 * Attach the shared team Socket.io server instance (owned by team integration).
 * Enforces JWT authentication and server-controlled rooms.
 */
function attachSocketServer(io) {
  ioInstance = io;

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) {
        return next(new Error('Unauthorized'));
      }
      const decoded = jwt.verify(token, env.jwtAccessSecret);
      const user = await User.findById(decoded.sub).select('_id role isActive');
      if (!user || !user.isActive) {
        return next(new Error('Unauthorized'));
      }
      socket.user = { id: user._id.toString(), role: user.role };
      return next();
    } catch (err) {
      return next(new Error('Unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    // Always join server-controlled user room; never trust client-provided userId
    socket.join(`user:${socket.user.id}`);

    socket.on('ride:join', async ({ rideId } = {}, ack) => {
      try {
        if (!rideId || !/^[0-9a-fA-F]{24}$/.test(String(rideId))) {
          if (typeof ack === 'function') ack({ ok: false, error: 'INVALID_ID' });
          return;
        }
        const ride = await Ride.findById(rideId).select('riderId captainId');
        if (!ride) {
          if (typeof ack === 'function') ack({ ok: false, error: 'RIDE_NOT_FOUND' });
          return;
        }
        const isParticipant =
          socket.user.role === 'ADMIN' ||
          ride.riderId.toString() === socket.user.id ||
          (ride.captainId && ride.captainId.toString() === socket.user.id);

        if (!isParticipant) {
          if (typeof ack === 'function') ack({ ok: false, error: 'NOT_RIDE_PARTICIPANT' });
          return;
        }

        socket.join(`ride:${rideId}`);
        if (typeof ack === 'function') ack({ ok: true });
      } catch (err) {
        if (typeof ack === 'function') ack({ ok: false, error: 'INTERNAL_SERVER_ERROR' });
      }
    });
  });
}

function subscribeHook(eventName, handler) {
  if (!eventSubscribers[eventName]) {
    throw new Error(`Unknown socket hook event: ${eventName}`);
  }
  eventSubscribers[eventName].add(handler);
  return () => eventSubscribers[eventName].delete(handler);
}

function notifySubscribers(eventName, payload) {
  for (const handler of eventSubscribers[eventName]) {
    try {
      handler(payload);
    } catch (err) {
      if (env.nodeEnv !== 'test') {
        console.error(`Hook listener error for ${eventName}:`, err.message);
      }
    }
  }
}

function emitRideUpdate({ rideId, riderId, captainId, status, timestamps }) {
  const payload = { rideId, status, timestamps };
  if (ioInstance) {
    if (riderId) ioInstance.to(`user:${riderId}`).emit('ride:update', payload);
    if (captainId) ioInstance.to(`user:${captainId}`).emit('ride:update', payload);
    ioInstance.to(`ride:${rideId}`).emit('ride:update', payload);
  }
  notifySubscribers('rideUpdate', { ...payload, riderId, captainId });
}

function emitRideOtp({ rideId, riderId, otp, expiresAt }) {
  const payload = { rideId, otp, expiresAt };
  // Never broadcast OTP to ride room or captain; only emit to rider's private user room
  if (ioInstance && riderId) {
    ioInstance.to(`user:${riderId}`).emit('ride:otp', payload);
  }
  notifySubscribers('rideOtp', { ...payload, riderId });
}

function emitRidePayment({ rideId, riderId, captainId, paymentStatus, amountPaise }) {
  const payload = { rideId, paymentStatus, amountPaise };
  if (ioInstance) {
    if (riderId) ioInstance.to(`user:${riderId}`).emit('ride:payment', payload);
    if (captainId) ioInstance.to(`user:${captainId}`).emit('ride:payment', payload);
  }
  notifySubscribers('ridePayment', { ...payload, riderId, captainId });
}

function notifyDispatchNewRide(ride) {
  notifySubscribers('dispatchRequested', {
    rideId: ride._id.toString(),
    riderId: ride.riderId.toString(),
    pickup: ride.pickup,
    drop: ride.drop,
    fare: ride.fare
  });
}

function resetSocketHooks() {
  ioInstance = null;
  Object.values(eventSubscribers).forEach((set) => set.clear());
}

module.exports = {
  attachSocketServer,
  subscribeHook,
  emitRideUpdate,
  emitRideOtp,
  emitRidePayment,
  notifyDispatchNewRide,
  resetSocketHooks
};
