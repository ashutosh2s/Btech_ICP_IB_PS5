<<<<<<< HEAD
import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login'
import Signup from './pages/Signup'

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
    </Routes>
  )
}

export default App
=======

import './App.css'

function App() {
  return (
    <div className="app">
      <header className="navbar">
        <h2 className="logo">TeamSpace</h2>

        <nav>
          <a href="#home">Home</a>
          <a href="#projects">Projects</a>
          <a href="#about">About</a>
        </nav>

        <button className="login-btn">Get Started</button>
      </header>

      <main className="hero" id="home">
        <div className="hero-content">
          <span className="tag">Welcome to TeamSpace</span>

          <h1>
            Build Something
            <span> Amazing Together.</span>
          </h1>

          <p>
            A collaborative workspace designed to help teams
            organize projects, manage tasks and achieve more together.
          </p>

          <div className="hero-buttons">
            <button className="primary-btn">Get Started</button>
            <button className="secondary-btn">Learn More</button>
          </div>
        </div>

        <div className="hero-card">
          <div className="card-top">
            <span>Project Overview</span>
            <span className="status">Active</span>
          </div>

          <h2>Team Collaboration</h2>
          <p>Keep your team organized and productive.</p>

          <div className="progress-section">
            <div className="progress-label">
              <span>Project Progress</span>
              <strong>75%</strong>
            </div>

            <div className="progress-bar">
              <div className="progress-fill"></div>
            </div>
          </div>

          <div className="stats">
            <div>
              <h3>12</h3>
              <span>Tasks</span>
            </div>
            <div>
              <h3>06</h3>
              <span>Members</span>
            </div>
            <div>
              <h3>08</h3>
              <span>Completed</span>
            </div>
          </div>
        </div>
      </main>

      <section className="features" id="projects">
        <h2>Everything Your Team Needs</h2>

        <div className="feature-grid">
          <div className="feature-card">
            <h3>Project Management</h3>
            <p>Organize projects and keep track of progress.</p>
          </div>

          <div className="feature-card">
            <h3>Team Collaboration</h3>
            <p>Work together and share ideas efficiently.</p>
          </div>

          <div className="feature-card">
            <h3>Task Tracking</h3>
            <p>Manage tasks and complete work on time.</p>
          </div>
        </div>
      </section>

      <footer>
        <p>© 2026 TeamSpace. Built with React.</p>
      </footer>
    </div>
  )
}

export default App
>>>>>>> origin/main
