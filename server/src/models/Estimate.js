const mongoose = require('mongoose');

const geoPointSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point',
      required: true
    },
    coordinates: {
      type: [Number], // [longitude, latitude]
      required: true,
      validate: {
        validator(coords) {
          return (
            Array.isArray(coords) &&
            coords.length === 2 &&
            coords[0] >= -180 &&
            coords[0] <= 180 &&
            coords[1] >= -90 &&
            coords[1] <= 90
          );
        },
        message: 'Coordinates must be [longitude, latitude] within valid ranges'
      }
    }
  },
  { _id: false }
);

const locationSchema = new mongoose.Schema(
  {
    address: { type: String, required: true, trim: true, maxlength: 300 },
    point: { type: geoPointSchema, required: true }
  },
  { _id: false }
);

const estimateSchema = new mongoose.Schema(
  {
    riderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    pickup: {
      type: locationSchema,
      required: true
    },
    drop: {
      type: locationSchema,
      required: true
    },
    route: {
      polyline: { type: String, default: '' },
      distanceM: { type: Number, required: true, min: 1 },
      durationS: { type: Number, required: true, min: 1 }
    },
    fare: {
      basePaise: { type: Number, required: true, min: 0 },
      distancePaise: { type: Number, required: true, min: 0 },
      timePaise: { type: Number, required: true, min: 0 },
      surgeMultiplier: { type: Number, required: true, min: 1 },
      totalPaise: { type: Number, required: true, min: 0 },
      currency: { type: String, default: 'INR' }
    },
    expiresAt: {
      type: Date,
      required: true
    }
  },
  {
    timestamps: true
  }
);

estimateSchema.index({ riderId: 1, createdAt: -1 });
estimateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Estimate = mongoose.model('Estimate', estimateSchema);

module.exports = { Estimate, locationSchema };
