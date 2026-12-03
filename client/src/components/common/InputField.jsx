
function InputField({
  label,
  name,
  type = 'text',
  value,
  onChange,
  placeholder,
  error
}) {
  return (
    <div className="w-full">
      <label htmlFor={name} className="mb-2 block font-semibold">
        {label}
      </label>

      <input
        id={name}
        name={name}
        type={type}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`w-full rounded-xl border p-3 outline-none focus:border-yellow-400 ${
          error ? 'border-red-500' : 'border-gray-300'
        }`}
      />

      {error && (
        <p className="mt-1 text-sm text-red-600">{error}</p>
      )}
    </div>
  )
}

export default InputField
