
function Loader({ text = 'Please wait...' }) {
  return (
    <div className="flex items-center justify-center gap-3 p-4">
      <div className="h-6 w-6 animate-spin rounded-full border-4 border-gray-200 border-t-yellow-400"></div>
      <span className="font-semibold">{text}</span>
    </div>
  )
}

export default Loader
