const mongoose = require('mongoose');

const ROLES = Object.freeze({
  RIDER: 'RIDER',
  CAPTAIN: 'CAPTAIN',
  ADMIN: 'ADMIN'
});

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: 2,
      maxlength: 100
    },
    email: {
      type: String,
      trim: true,
      lowercase: true
    },
    phone: {
      type: String,
      trim: true
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
      select: false
    },
    role: {
      type: String,
      enum: Object.values(ROLES),
      required: [true, 'Role is required']
    },
    isActive: {
      type: Boolean,
      default: true
    },
    isPaymentFlagged: {
      type: Boolean,
      default: false
    },
    rating: {
      avg: { type: Number, default: 0, min: 0, max: 5 },
      count: { type: Number, default: 0, min: 0 }
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform(doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      }
    }
  }
);

userSchema.pre('validate', function validateContactIdentifier(next) {
  if (!this.email && !this.phone) {
    return next(new Error('Either email or phone is required'));
  }
  return next();
});

// Partial unique indexes allow optional email or phone without null collisions
userSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: { email: { $type: 'string' } }
  }
);

userSchema.index(
  { phone: 1 },
  {
    unique: true,
    partialFilterExpression: { phone: { $type: 'string' } }
  }
);

const User = mongoose.model('User', userSchema);

module.exports = { User, ROLES };
