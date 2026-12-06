import { Link } from "react-router";
import { useAuth } from "../context/AuthContext.jsx";
import {
  ArrowUpRight,
  Check,
  Code2,
  FileCode2,
  Files,
  PencilRuler,
  UsersRound,
} from "lucide-react";
import "./LandingFeatures.css";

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
    cardArea.style.setProperty("--circle-x", `${(x - 0.5) * 18}px`);
    cardArea.style.setProperty("--circle-y", `${(y - 0.5) * 18}px`);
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

      {/* Existing hero section and interactive preview card are preserved. */}
      <section className="landing-hero">
        <div className="hero-copy">
          <p className="eyebrow">COLLABORATE. CREATE. CODE.</p>

          <h1>
            Build something
            <br />
            great together.
          </h1>

          <p className="hero-description">
            A collaborative workspace where developers can code, share ideas,
            and build projects together in real time.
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

            <span className="hero-card-label">CO-CREATE / 001</span>
          </div>
        </div>
      </section>

      {/* Product features */}
      <section className="cl-features" aria-labelledby="cl-features-title">
        <div className="cl-features-inner">
          <div className="cl-features-heading">
            <p className="cl-features-eyebrow">THE WORKSPACE</p>
            <h2 id="cl-features-title">
              Everything clicks
              <br />
              <span>when you build together.</span>
            </h2>
            <p className="cl-features-intro">
              One shared space for your code, ideas, tools, and teammates.
              No switching between tabs to stay in sync.
            </p>
          </div>

          <div className="cl-feature-grid">
            {/* Multiple files */}
            <article className="cl-feature-card cl-feature-files cl-float-a">
              <div className="cl-feature-card-top">
                <span className="cl-feature-icon cl-icon-blue">
                  <Files size={19} strokeWidth={1.8} />
                </span>
                <span className="cl-feature-index">01 / WORKSPACE</span>
              </div>

              <div className="cl-file-preview" aria-hidden="true">
                <div className="cl-file-window-bar">
                  <span></span><span></span><span></span>
                  <small>PROJECT FILES</small>
                  <b>+</b>
                </div>
                <div className="cl-file-tabs">
                  <span className="is-active"><FileCode2 size={12} /> Main.java</span>
                  <span><Code2 size={12} /> utils.py</span>
                  <span><FileCode2 size={12} /> app.cpp</span>
                </div>
                <div className="cl-file-status">
                  <span className="cl-file-status-dot"></span>
                  3 files open in one room
                </div>
              </div>

              <h3>Multiple file support</h3>
              <p>
                Create and switch between project files while everyone in the
                room stays on the same shared workspace.
              </p>
              <span className="cl-feature-corner"><ArrowUpRight size={16} /></span>
            </article>

            {/* Shared whiteboard */}
            <article className="cl-feature-card cl-feature-board cl-float-b">
              <div className="cl-feature-card-top">
                <span className="cl-feature-icon cl-icon-lime">
                  <PencilRuler size={19} strokeWidth={1.8} />
                </span>
                <span className="cl-feature-index">02 / IDEAS</span>
              </div>

              <div className="cl-board-preview" aria-hidden="true">
                <div className="cl-board-note cl-board-note-one">Plan</div>
                <div className="cl-board-note cl-board-note-two">Build</div>
                <div className="cl-board-note cl-board-note-three">Ship</div>
                <div className="cl-board-connector cl-board-connector-one"></div>
                <div className="cl-board-connector cl-board-connector-two"></div>
                <span className="cl-board-cursor">A</span>
                <span className="cl-board-cursor cl-board-cursor-you">K</span>
                <small>SHARED WHITEBOARD</small>
              </div>

              <h3>Shared whiteboard</h3>
              <p>
                Sketch flows, map ideas, and plan together on a canvas that
                updates for everyone in real time.
              </p>
              <span className="cl-feature-corner"><ArrowUpRight size={16} /></span>
            </article>

            {/* Four languages */}
            <article className="cl-feature-card cl-feature-languages cl-float-c">
              <div className="cl-feature-card-top">
                <span className="cl-feature-icon cl-icon-purple">
                  <Code2 size={19} strokeWidth={1.8} />
                </span>
                <span className="cl-feature-index">03 / EXECUTION</span>
              </div>

              <div className="cl-language-preview" aria-label="Java, Python, C and C++">
                <span className="cl-language-chip cl-java">Java</span>
                <span className="cl-language-chip cl-python">Python</span>
                <span className="cl-language-chip cl-c">C</span>
                <span className="cl-language-chip cl-cpp">C++</span>
              </div>

              <h3>Four languages. One editor.</h3>
              <p>
                Write and run Java, Python, C, and C++ in isolated Docker
                environments, right from your workspace.
              </p>
              <span className="cl-feature-corner"><ArrowUpRight size={16} /></span>
            </article>

            {/* Multiple users */}
            <article className="cl-feature-card cl-feature-team cl-float-d">
              <div className="cl-feature-card-top">
                <span className="cl-feature-icon cl-icon-orange">
                  <UsersRound size={19} strokeWidth={1.8} />
                </span>
                <span className="cl-feature-index">04 / TEAMWORK</span>
              </div>

              <div className="cl-team-preview" aria-hidden="true">
                <div className="cl-team-avatars">
                  <span className="cl-avatar cl-avatar-one">K</span>
                  <span className="cl-avatar cl-avatar-two">A</span>
                  <span className="cl-avatar cl-avatar-three">M</span>
                  <span className="cl-avatar cl-avatar-more">…</span>
                </div>
                <div className="cl-team-presence">
                  <span className="cl-presence-dot"></span>
                  Teammates in this room
                </div>
                <div className="cl-team-cursor-line">
                  <span></span><span></span><span></span>
                </div>
              </div>

              <h3>Multiple users, live</h3>
              <p>
                Collaborate in the same room with live cursors, participant
                presence, and shared code changes.
              </p>
              <span className="cl-feature-corner"><ArrowUpRight size={16} /></span>
            </article>
          </div>

          <div className="cl-features-footnote">
            <span><Check size={14} /> Built for collaborative workflows</span>
            <span>CODE / CANVAS / TEAM / REPEAT</span>
          </div>
        </div>
      </section>
    </main>
  );
}

export default Landing;
