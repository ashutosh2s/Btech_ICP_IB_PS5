
function Navbar() {
  return (
    <header className="navbar">
      <h2 className="logo">TeamSpace</h2>

      <nav>
        <a href="#home">Home</a>
        <a href="#projects">Projects</a>
        <a href="#about">About</a>
      </nav>

      <button className="login-btn">
        Get Started
      </button>
    </header>
  )
}

export default Navbar
