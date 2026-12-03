
function EmptyState({
  title = "Nothing here yet",
  description = "Start by adding your first item.",
  action
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">📂</div>

      <h3>{title}</h3>

      <p>{description}</p>

      {action && (
        <button onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  )
}

export default EmptyState
