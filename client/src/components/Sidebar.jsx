
function Sidebar() {
  return (
    <aside className="sidebar">
      <div className="sidebar-heading">
        <h3>Workspace</h3>
      </div>

      <ul className="sidebar-menu">
        <li>
          <a href="#home">🏠 Dashboard</a>
        </li>
        <li>
          <a href="#projects">📁 Projects</a>
        </li>
        <li>
          <a href="#tasks">✓ My Tasks</a>
        </li>
        <li>
          <a href="#team">👥 Team Members</a>
        </li>
        <li>
          <a href="#settings">⚙ Settings</a>
        </li>
      </ul>
    </aside>
  )
}

export default Sidebar
