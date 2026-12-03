
function Card({ title, description, children }) {
  return (
    <div className="custom-card">
      <div className="custom-card-header">
        <h3>{title}</h3>
      </div>

      <div className="custom-card-body">
        <p>{description}</p>
        {children}
      </div>
    </div>
  )
}

export default Card
