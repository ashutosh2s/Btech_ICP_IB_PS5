
function registerRiderHandlers(io, socket, {
  getRide
}) {
  socket.on("rider:join-ride", async ({ rideId }) => {
    try {
      const ride = await getRide(rideId);

      if (!ride) {
        socket.emit("error:message", {
          message: "Ride not found"
        });
        return;
      }

      socket.join(String(rideId));

      socket.emit("ride:joined", {
        rideId,
        status: ride.status
      });
    } catch (error) {
      socket.emit("error:message", {
        message: error.message
      });
    }
  });

  socket.on("rider:leave-ride", ({ rideId }) => {
    socket.leave(String(rideId));
  });
}

// Call this whenever ride status or captain location changes.
function notifyRider(io, rideId, event, data) {
  io.to(String(rideId)).emit(event, data);
}

module.exports = {
  registerRiderHandlers,
  notifyRider
};
