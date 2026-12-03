
function Loading({ message = "Loading, please wait..." }) {
  return (
    <div className="loading-container" role="status">
      <div className="loading-spinner"></div>
      <p>{message}</p>
    </div>
  )
}

export default Loading
