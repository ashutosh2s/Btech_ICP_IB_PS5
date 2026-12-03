
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bike, ArrowRight } from 'lucide-react'
import InputField from '../components/common/InputField'
import { validateSignup } from '../utils/validation'

function Signup() {
  const [role, setRole] = useState('RIDER')

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: ''
  })

  const [errors, setErrors] = useState({})

  const handleChange = (e) => {
    setForm({
      ...form,
      [e.target.name]: e.target.value
    })
  }

  const handleSubmit = (e) => {
    e.preventDefault()

    const validationErrors = validateSignup(form)
    setErrors(validationErrors)

    if (Object.keys(validationErrors).length === 0) {
      alert(`${role} Signup validation successful`)
    }
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">

      {/* Left Section */}

      <section className="hidden flex-col justify-between bg-yellow-400 p-12 md:flex">

        <h1 className="text-4xl font-black">
          rapido.
        </h1>

        <div>
          <Bike size={90} />

          <h2 className="mt-8 text-5xl font-black">
            Join the ride.
          </h2>

          <p className="mt-4 text-lg">
            Fast, affordable and reliable bike rides.
          </p>
        </div>

        <p className="font-semibold">
          Fast. Safe. Affordable.
        </p>

      </section>

      {/* Right Section */}

      <section className="flex items-center justify-center p-6">

        <form
          onSubmit={handleSubmit}
          className="w-full max-w-md"
        >

          <h1 className="text-3xl font-black">
            Create Account
          </h1>

          <p className="mt-2 text-gray-500">
            Join Rapido and start your journey
          </p>

          {/* Role Selection */}

          <div className="mt-8 grid grid-cols-2 gap-3">

            {['RIDER', 'CAPTAIN'].map((item) => (
              <button
                key={item}
                type="button"
                onClick={() => setRole(item)}
                className={`rounded-xl border p-3 font-bold ${
                  role === item
                    ? 'border-yellow-400 bg-yellow-400'
                    : 'border-gray-300'
                }`}
              >
                {item}
              </button>
            ))}

          </div>

          {/* Name */}

          <div className="mt-6">
            <InputField
              label="Full Name"
              name="name"
              type="text"
              value={form.name}
              onChange={handleChange}
              placeholder="Enter your full name"
              error={errors.name}
            />
          </div>

          {/* Email */}

          <div className="mt-5">
            <InputField
              label="Email Address"
              name="email"
              type="email"
              value={form.email}
              onChange={handleChange}
              placeholder="Enter your email"
              error={errors.email}
            />
          </div>

          {/* Phone */}

          <div className="mt-5">
            <InputField
              label="Mobile Number"
              name="phone"
              type="tel"
              value={form.phone}
              onChange={handleChange}
              placeholder="Enter 10-digit mobile number"
              error={errors.phone}
            />
          </div>

          {/* Password */}

          <div className="mt-5">
            <InputField
              label="Password"
              name="password"
              type="password"
              value={form.password}
              onChange={handleChange}
              placeholder="Create a password"
              error={errors.password}
            />
          </div>

          {/* Signup Button */}

          <button
            type="submit"
            className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 p-4 font-bold hover:bg-yellow-500"
          >
            Create Account
            <ArrowRight size={20} />
          </button>

          {/* Login Link */}

          <p className="mt-6 text-center text-gray-600">
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-bold underline"
            >
              Login
            </Link>
          </p>

        </form>

      </section>

    </div>
  )
}

export default Signup
