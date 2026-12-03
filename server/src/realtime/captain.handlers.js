
function registerCaptainHandlers(io, socket, {
  updateLocation,
  setAvailability,
  acceptRide,
  declineRide
}) {
  socket.on("captain:online", async () => {
    try {
      await setAvailability(socket.user.id, "ONLINE");
      socket.join(String(socket.user.id));
      socket.emit("captain:status", { status: "ONLINE" });
    } catch (error) {
      socket.emit("error:message", { message: error.message });
    }
  });

  socket.on("captain:offline", async () => {
    try {
      await setAvailability(socket.user.id, "OFFLINE");
      socket.emit("captain:status", { status: "OFFLINE" });
    } catch (error) {
      socket.emit("error:message", { message: error.message });
    }
  });

  socket.on("captain:location", async (data) => {
    try {
      await updateLocation(socket.user.id, data.location);

      socket.emit("captain:location:updated", {
        success: true
      });
    } catch (error) {
      socket.emit("error:message", { message: error.message });
    }
  });

  socket.on("ride:accept", async ({ rideId }) => {
    try {
      const ride = await acceptRide(socket.user.id, rideId);

      io.to(String(rideId)).emit("ride:accepted", {
        rideId,
        captainId: socket.user.id
      });
    } catch (error) {
      socket.emit("ride:accept:failed", {
        message: error.message
      });
    }
  });

  socket.on("ride:decline", async ({ rideId }) => {
    try {
      await declineRide(socket.user.id, rideId);

      io.emit(`ride:response:${rideId}`, {
        captainId: socket.user.id,
        response: "DECLINED"
      });
    } catch (error) {
      socket.emit("error:message", { message: error.message });
    }
  });
}

module.exports = registerCaptainHandlers;
