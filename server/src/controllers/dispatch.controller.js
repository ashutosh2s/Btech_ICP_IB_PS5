
const {
  findCaptainsWithExpandingRadius,
  offerCaptainsSequentially
} = require("../services/dispatch.service");

function createDispatchController({ Captain, Ride, io }) {
  async function dispatchRide(req, res, next) {
    try {
      const { rideId } = req.params;

      const ride = await Ride.findById(rideId);

      if (!ride) {
        return res.status(404).json({
          message: "Ride not found"
        });
      }

      const pickup = ride.pickupLocation;

      const captains = await Captain.find({
        status: "ONLINE",
        currentRideId: null
      });

      const searchResult = findCaptainsWithExpandingRadius({
        captains,
        pickup
      });

      if (!searchResult.captains.length) {
        return res.status(404).json({
          message: "No nearby captains available"
        });
      }

      const result = await offerCaptainsSequentially({
        captains: searchResult.captains,

        sendOffer: async (captain) => {
          io.to(String(captain._id)).emit("ride:offer", {
            rideId: String(ride._id),
            pickup
          });
        },

        waitForResponse: (captain) =>
          new Promise((resolve) => {
            const timeout = setTimeout(
              () => resolve("TIMEOUT"),
              15000
            );

            const onResponse = (data) => {
              if (String(data.captainId) !== String(captain._id)) {
                return;
              }

              clearTimeout(timeout);
              io.off(`ride:response:${rideId}`, onResponse);
              resolve(data.response);
            };

            io.on(`ride:response:${rideId}`, onResponse);
          })
      });

      if (result.status !== "ACCEPTED") {
        return res.status(404).json({
          message: "No captain accepted the ride"
        });
      }

      return res.status(200).json({
        message: "Captain accepted the ride",
        captainId: result.captainId
      });
    } catch (error) {
      next(error);
    }
  }

  return { dispatchRide };
}

module.exports = createDispatchController;
