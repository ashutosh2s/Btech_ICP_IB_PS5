const mongoose = require('mongoose');
const { env } = require('../config/env');

const settingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'ACTIVE',
      unique: true,
      immutable: true
    },
    baseFarePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 2000
    },
    perKmPaise: {
      type: Number,
      required: true,
      min: 0,
      default: 800
    },
    perMinutePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 125
    },
    minFarePaise: {
      type: Number,
      required: true,
      min: 0,
      default: () => env.minFarePaise || 3000
    },
    captainSharePct: {
      type: Number,
      required: true,
      min: 1,
      max: 100,
      default: 80
    },
    surgeCap: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
      default: 2.0
    },
    cancelFeePaise: {
      type: Number,
      required: true,
      min: 0,
      default: 2000
    },
    currency: {
      type: String,
      required: true,
      default: 'INR',
      uppercase: true
    }
  },
  {
    timestamps: true
  }
);

const Settings = mongoose.model('Settings', settingsSchema);

async function getOrSeedActiveSettings() {
  return Settings.findOneAndUpdate(
    { key: 'ACTIVE' },
    {
      $setOnInsert: {
        key: 'ACTIVE',
        baseFarePaise: 2000,
        perKmPaise: 800,
        perMinutePaise: 125,
        minFarePaise: env.minFarePaise || 3000,
        captainSharePct: 80,
        surgeCap: 2.0,
        cancelFeePaise: 2000,
        currency: 'INR'
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
}

module.exports = { Settings, getOrSeedActiveSettings };
