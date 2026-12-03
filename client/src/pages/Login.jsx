
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Bike, ArrowRight } from 'lucide-react'
import InputField from '../components/common/InputField'
import { validateLogin } from '../utils/validation'

function Login() {
  const [role, setRole] = useState('RIDER')
  const [form, setForm] = useState({
    email: '',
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

    const validationErrors = validateLogin(form)
    setErrors(validationErrors)

    if (Object.keys(validationErrors).length === 0) {
      alert('Login form validation successful')
    }
  }

  return (
    <div className="grid min-h-screen md:grid-cols-2">
      <section className="hidden flex-col justify-between bg-yellow-400 p-12 md:flex">
        <h1 className="text-4xl font-black">rapido.</h1>

        <div>
          <Bike size={90} />
          <h2 className="mt-8 text-5xl font-black">
            Your journey starts here.
          </h2>
          <p className="mt-4 text-lg">
            Fast, affordable and reliable bike rides.
          </p>
        </div>

        <p className="font-semibold">Fast. Safe. Affordable.</p>
      </section>

      <section className="flex items-center justify-center p-6">
        <form onSubmit={handleSubmit} className="w-full max-w-md">
          <h1 className="text-3xl font-black">Welcome Back!</h1>
          <p className="mt-2 text-gray-500">
            Login to your Rapido account
          </p>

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

          <div className="mt-6">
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

          <div className="mt-5">
            <InputField
              label="Password"
              name="password"
              type="password"
              value={form.password}
              onChange={handleChange}
              placeholder="Enter your password"
              error={errors.password}
            />
          </div>

          <button
            type="submit"
            className="mt-8 flex w-full items-center justify-center gap-2 rounded-xl bg-yellow-400 p-4 font-bold hover:bg-yellow-500"
          >
            Login <ArrowRight size={20} />
          </button>

          <p className="mt-6 text-center text-gray-600">
            Don't have an account?{' '}
            <Link to="/signup" className="font-bold underline">
              Sign up
            </Link>
          </p>
        </form>
      </section>
    </div>
  )
}

export default Login
