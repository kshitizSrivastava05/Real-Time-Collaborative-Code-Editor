import { Link } from "react-router";
import { useAuth } from "../context/AuthContext.jsx";

function Landing() {
  const { isAuthenticated, loading } = useAuth();

  function handleCardMove(event) {
    // Apply tilt only when using a mouse.
    if (event.pointerType !== "mouse") return;

    const cardArea = event.currentTarget;
    const rect = cardArea.getBoundingClientRect();

    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;

    const tiltX = (0.5 - y) * 10;
    const tiltY = (x - 0.5) * 10;

    cardArea.style.setProperty("--tilt-x", `${tiltX}deg`);
    cardArea.style.setProperty("--tilt-y", `${tiltY}deg`);

    cardArea.style.setProperty(
      "--circle-x",
      `${(x - 0.5) * 18}px`
    );

    cardArea.style.setProperty(
      "--circle-y",
      `${(y - 0.5) * 18}px`
    );
  }

  function handleCardLeave(event) {
    const cardArea = event.currentTarget;

    cardArea.style.setProperty("--tilt-x", "0deg");
    cardArea.style.setProperty("--tilt-y", "0deg");
    cardArea.style.setProperty("--circle-x", "0px");
    cardArea.style.setProperty("--circle-y", "0px");
  }

  return (
    <main className="landing-page">
      <nav className="landing-nav">
        <Link to="/" className="brand">
          co.lab
        </Link>

        {!loading && (
          <div className="nav-links">
            {isAuthenticated ? (
              <Link to="/workspace" className="signup-link">
                Go To Dashboard
              </Link>
            ) : (
              <>
                <Link to="/signin">Sign In</Link>
                <Link to="/signup" className="signup-link">
                  Get Started
                </Link>
              </>
            )}
          </div>
        )}
      </nav>

      <section className="landing-hero">
        <div className="hero-copy">
          <p className="eyebrow">
            COLLABORATE. CREATE. CODE.
          </p>

          <h1>
            Build something
            <br />
            great together.
          </h1>

          <p className="hero-description">
            A collaborative workspace where developers can code,
            share ideas, and build projects together in real time.
          </p>

          {!loading && (
            <div className="hero-actions">
              {isAuthenticated ? (
                <Link to="/workspace" className="primary-button">
                  Go To Dashboard
                </Link>
              ) : (
                <>
                  <Link to="/signup" className="primary-button">
                    Get Started
                  </Link>

                  <Link to="/signin" className="secondary-button">
                    Sign In
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        <div
          className="hero-visual"
          onPointerMove={handleCardMove}
          onPointerLeave={handleCardLeave}
        >
          <div className="hero-card-outline"></div>

          <div className="hero-interactive-card">
            <div className="hero-card-diagonal"></div>

            <div className="hero-card-circle"></div>

            {/* Mini code editor */}
            <div className="hero-mini-editor">
              <div className="hero-editor-header">
                <div className="hero-window-dots">
                  <i></i>
                  <i></i>
                  <i></i>
                </div>
                <span>co.lab / app.js</span>
                <small>LIVE</small>
              </div>

              <div className="hero-code-content">
                <div><span>01</span><i className="code-purple"></i></div>
                <div><span>02</span><i className="code-green"></i></div>
                <div><span>03</span><i className="code-white"></i></div>
                <div><span>04</span><i className="code-blue"></i></div>
                <div><span>05</span><i className="code-short"></i></div>
              </div>

              <div className="hero-editor-cursor">K</div>
            </div>

            {/* Shared whiteboard */}
            <div className="hero-mini-canvas">
              <span>SHARED CANVAS</span>

              <div className="hero-canvas-shapes">
                <i></i>
                <i></i>
                <i></i>
              </div>

              <small>IDEAS / 02</small>
            </div>

            {/* Collaboration chat */}
            <div className="hero-chat-bubble">
              <div className="hero-chat-avatar">A</div>

              <div className="hero-chat-content">
                <strong>Alex</strong>
                <span>Looks good! Let's ship it.</span>
              </div>

              <div className="hero-chat-check">✓</div>
            </div>

            <span className="hero-card-label">
              CO-CREATE / 001
            </span>
          </div>
        </div>
      </section>
    </main>
  );
}

export default Landing;
