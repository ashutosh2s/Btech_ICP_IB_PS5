export const validateLogin = (form) => {
  const errors = {}

  if (!form.email.trim()) {
    errors.email = 'Email is required'
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Enter a valid email'
  }

  if (!form.password) {
    errors.password = 'Password is required'
  }

  return errors
}

export const validateSignup = (form) => {
  const errors = {}

  if (!form.name.trim()) {
    errors.name = 'Name is required'
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) {
    errors.email = 'Enter a valid email'
  }

  if (!/^[6-9]\d{9}$/.test(form.phone)) {
    errors.phone = 'Enter a valid 10-digit mobile number'
  }

  if (form.password.length < 8) {
    errors.password = 'Password must contain at least 8 characters'
  }

  return errors
}