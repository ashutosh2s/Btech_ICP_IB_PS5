const mongoose = require('mongoose');

const TRANSACTION_TYPES = Object.freeze({
  TOPUP: 'TOPUP',
  RIDE_PAYMENT: 'RIDE_PAYMENT',
  CAPTAIN_EARNING: 'CAPTAIN_EARNING',
  PLATFORM_FEE: 'PLATFORM_FEE',
  CANCEL_FEE: 'CANCEL_FEE',
  REFUND: 'REFUND'
});

const TRANSACTION_DIRECTIONS = Object.freeze({
  CREDIT: 'CREDIT',
  DEBIT: 'DEBIT'
});

const transactionSchema = new mongoose.Schema(
  {
    ownerKey: {
      type: String,
      required: true
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },
    rideId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      default: null
    },
    type: {
      type: String,
      enum: Object.values(TRANSACTION_TYPES),
      required: true
    },
    direction: {
      type: String,
      enum: Object.values(TRANSACTION_DIRECTIONS),
      required: true
    },
    amountPaise: {
      type: Number,
      required: true,
      min: [1, 'amountPaise must be a positive integer'],
      validate: {
        validator: Number.isInteger,
        message: 'amountPaise must be an integer'
      }
    },
    balanceAfterPaise: {
      type: Number,
      required: true,
      min: [0, 'balanceAfterPaise cannot be negative'],
      validate: {
        validator: Number.isInteger,
        message: 'balanceAfterPaise must be an integer'
      }
    },
    reference: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      trim: true,
      maxlength: 300,
      default: ''
    },
    isMock: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index({ rideId: 1, createdAt: -1 });
transactionSchema.index({ reference: 1 }, { unique: true });

function blockLedgerMutation() {
  throw new Error('Transaction ledger is append-only; updates and deletions are prohibited');
}

transactionSchema.pre('updateOne', blockLedgerMutation);
transactionSchema.pre('updateMany', blockLedgerMutation);
transactionSchema.pre('findOneAndUpdate', blockLedgerMutation);
transactionSchema.pre('deleteOne', blockLedgerMutation);
transactionSchema.pre('deleteMany', blockLedgerMutation);
transactionSchema.pre('findOneAndDelete', blockLedgerMutation);

const Transaction = mongoose.model('Transaction', transactionSchema);

module.exports = {
  Transaction,
  TRANSACTION_TYPES,
  TRANSACTION_DIRECTIONS
};
