# co.lab — Real-Time Collaborative Code Editor

**co.lab** is a collaborative development workspace where authenticated users can create or join rooms, edit code together in real time, sketch on a shared whiteboard, and communicate through room-based chat.

The project is being developed with a focus on real-time collaboration, room-level authorization, and a clean path toward persistent collaborative documents and isolated code execution.

> **Project status:** Core collaboration, room management, user authentication, and initial Yjs WebSocket authorization are implemented. Joined-member authorization testing, persistent collaborative data, production-grade code execution, automated tests, and deployment remain in progress.

---

## Features implemented

### Authentication and accounts

- User registration with name, username, email, and password.
- User login using JWT access tokens.
- Password hashing using `pwdlib`.
- Protected backend endpoints using bearer-token authentication.
- Frontend session validation and automatic session expiry handling.
- Dashboard logout that clears the saved access token and returns the user to sign-in.
- Readable formatting for FastAPI validation errors in the frontend.

### Room management

- Create rooms with a user-defined name.
- Generate unique room IDs.
- Join an existing room using its room ID.
- Display **Your Rooms** and **Saved Rooms** on the dashboard.
- Restrict room deletion to the room owner.
- Store room metadata and room membership in PostgreSQL.
- Use the authenticated user's database ID for `RoomMember` membership records.

### Collaborative code editor

- Monaco Editor as the code-editing interface.
- Real-time document synchronization using Yjs.
- `y-websocket` for WebSocket transport.
- `y-monaco` to bind Monaco Editor models to shared Yjs text.
- Multiple files in a room, with shared file metadata and content.
- Live collaborator presence and cursor/selection awareness.
- Editor theme switching between light and dark modes.

### Shared whiteboard

- Tldraw provides the whiteboard interface.
- Whiteboard document records are synchronized through a Yjs shared map.
- Editor and whiteboard are available as separate workspace views.

### Room chat

- Room-based real-time chat over WebSockets.
- JWT authentication for chat connections.
- Server-side room membership checks before chat access and message handling.
- Messages display the sender's registered account name.
- The current user's own messages are visually distinguished from other participants' messages.
- Basic in-memory chat history is sent to users when they connect.

### Initial Yjs WebSocket authorization

- A protected endpoint issues a short-lived, room-specific Yjs ticket: `POST /rooms/{room_id}/yjs-ticket`.
- Ticket claims include the authenticated user ID, room ID, purpose (`yjs`), and expiry.
- The Yjs ASGI validation layer checks the ticket signature and expiry, verifies its purpose and room, and checks current room membership before forwarding the connection to `pycrdt`.
- A non-member access test has returned **HTTP 403 Forbidden** from the ticket endpoint.

---

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, Tailwind CSS, React Router |
| Code editor | Monaco Editor, `@monaco-editor/react` |
| Collaboration | Yjs, `y-websocket`, `y-monaco`, `y-protocols` |
| Whiteboard | Tldraw |
| Icons | Lucide React |
| Backend | Python, FastAPI |
| Database and ORM | PostgreSQL, SQLAlchemy |
| Validation | Pydantic |
| Authentication | JWT, `pwdlib` password hashing |
| Yjs WebSocket server | `pycrdt`, ASGI adapter |
| Real-time chat | FastAPI WebSockets |

---

## High-level architecture

```text
React + Vite frontend
  ├── Authentication pages and dashboard
  ├── Monaco Editor ── Yjs ── y-monaco
  ├── Tldraw whiteboard ── Yjs shared records
  └── Room chat WebSocket
          │
          ▼
FastAPI backend
  ├── User routes and JWT authentication
  ├── Room routes and membership authorization
  ├── Short-lived Yjs ticket endpoint
  ├── Chat WebSocket authentication and authorization
  └── Yjs ASGI validation layer
          │
          ├── PostgreSQL / SQLAlchemy
          │     ├── Users
          │     ├── Rooms
          │     └── Room members
          │
          └── pycrdt WebSocket synchronization server
```

---

## Project structure

The following is a high-level view of the current application structure. Some supporting files are omitted for readability.

```text
co.lab/
├── Backend/
│   ├── app/
│   │   ├── user/
│   │   │   ├── controller.py
│   │   │   ├── dtos.py
│   │   │   ├── models.py
│   │   │   └── router.py
│   │   ├── rooms/
│   │   │   ├── controller.py
│   │   │   ├── dtos.py
│   │   │   ├── models.py
│   │   │   └── router.py
│   │   ├── chat/
│   │   │   ├── manager.py
│   │   │   └── router.py
│   │   ├── websockets/
│   │   │   ├── server.py
│   │   │   └── room_validation.py
│   │   └── utils/
│   │       ├── db.py
│   │       ├── helpers.py
│   │       └── setting.py
│   ├── main.py
│   ├── requirements.txt
│   └── .env                 # create locally; do not commit
│
└── Frontend/
    ├── src/
    │   ├── app/
    │   │   ├── App.jsx
    │   │   └── App.css
    │   ├── components/
    │   │   └── ProtectedRoute.jsx
    │   ├── context/
    │   │   └── AuthContext.jsx
    │   ├── pages/
    │   │   ├── Landing.jsx
    │   │   ├── SignIn.jsx
    │   │   └── SignUp.jsx
    │   ├── services/
    │   │   └── auth.js
    │   ├── AppRoutes.jsx
    │   └── main.jsx
    ├── package.json
    └── .env                 # create locally; do not commit
```

---

## Local development setup

### Prerequisites

- Python with a version supported by the project's backend dependencies.
- Node.js and npm.
- PostgreSQL.
- A PostgreSQL database for the application.

### 1. Clone the repository

```bash
git clone https://github.com/kshitizSrivastava05/Real-Time-Collaborative-Code-Editor.git
cd Real-Time-Collaborative-Code-Editor
```

### 2. Configure the backend

Open a terminal in the `Backend` directory.

Create and activate a virtual environment (Windows PowerShell):

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
```

Install the backend dependencies:

```bash
pip install -r requirements.txt
```

Create `Backend/.env` and configure the values used by the backend settings:

```env
DB_CONNECTION=postgresql+psycopg://USERNAME:PASSWORD@HOST:5432/DATABASE_NAME
SECRET_KEY=REPLACE_WITH_A_LONG_RANDOM_SECRET
ALGORITHM=HS256
EXP_TIME=30
```

`EXP_TIME` is currently interpreted as **days** by the access-token creation code. Use a secure secret in local development and never commit real credentials or `.env` files.

Start the backend from the `Backend` directory:

```bash
fastapi dev main.py
```

The API is expected at `http://127.0.0.1:8000`. Interactive API documentation is available at `http://127.0.0.1:8000/docs`.

### 3. Configure the frontend

Open another terminal in the `Frontend` directory.

Install dependencies:

```bash
npm install
```

Create `Frontend/.env`:

```env
VITE_API_BASE_URL=http://127.0.0.1:8000
```

Start the Vite development server:

```bash
npm run dev
```

Open the local URL printed by Vite (commonly `http://localhost:5173`).

---

## Current API routes

The following routes are present in the current application implementation:

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/user/register` | Register a user |
| `POST` | `/user/login` | Authenticate and receive an access token |
| `GET` | `/user/is_auth` | Validate the current access token |
| `POST` | `/rooms/` | Create a room |
| `GET` | `/rooms/created` | List rooms created by the current user |
| `GET` | `/rooms/saved` | List rooms joined by the current user |
| `POST` | `/rooms/{room_id}/join` | Join a room |
| `POST` | `/rooms/{room_id}/yjs-ticket` | Issue a short-lived Yjs ticket after membership checks |
| `DELETE` | `/rooms/{room_id}/saved` | Remove a joined room from Saved Rooms |
| `GET` | `/rooms/{room_id}` | Retrieve room details |
| `DELETE` | `/rooms/{room_id}` | Delete a room (owner only) |
| WebSocket | `/ws/chat/{room_id}` | Room chat connection |
| WebSocket | `/ws/{room_id}` | Yjs document synchronization connection (ticket required) |

Room-management endpoints that modify or list a user's rooms require bearer-token authentication. The room details endpoint is currently public; authorization for Yjs synchronization and chat is checked separately.

---

## Current limitations and work in progress

The following items are **not yet complete** and should not be considered production-ready:

- **Yjs member test:** Owner access and non-member rejection have been exercised; successful synchronization for a separately authenticated joined member still needs explicit verification.
- **Yjs persistence:** Collaborative document updates and whiteboard records are not yet confirmed to persist across backend restarts. The current `pycrdt` synchronization server is started with the FastAPI application and does not yet have a verified durable-storage integration.
- **Chat persistence:** Chat history is currently held in the chat manager's in-memory store. It is lost when the backend process restarts.
- **Live membership revocation:** The current Yjs ticket is checked during connection establishment. A policy for disconnecting an already-connected Yjs client when its membership is revoked still needs implementation and testing.
- **WebSocket hardening:** Production Origin validation, rate limiting, connection limits, and operational monitoring still need attention.
- **Code execution:** The frontend has a terminal/run interface, but a production-ready Docker-backed execution service with strict isolation and resource limits is not yet complete.
- **Automated testing:** Comprehensive backend, frontend, authorization, and concurrency tests are still to be added.
- **Deployment:** Production deployment, HTTPS/WSS configuration, secrets management, and database backups are pending.
- **Database migrations:** A formal Alembic migration workflow is still to be configured and verified before making further schema changes.

---

## Roadmap

1. Finish Yjs authorization testing for owners and joined members; test expired, malformed, and wrong-room tickets.
2. Add a safe policy for revoking existing WebSocket sessions when room membership changes.
3. Persist Yjs documents, file metadata, and whiteboard state.
4. Persist chat messages in PostgreSQL and add paginated history.
5. Finish isolated Docker-based code execution for Java, Python, C++, and C.
6. Add automated tests for authentication, room permissions, WebSockets, concurrent editing, and execution.
7. Configure Alembic migrations and prepare deployment with HTTPS/WSS, secrets, logging, and backups.

---

## Security notes

- Keep `.env`, database credentials, JWT secrets, and access tokens out of version control.
- Use HTTPS and WSS in deployed environments.
- Keep authorization checks on the backend; frontend route protection is not a substitute for server-side access control.
- Treat Yjs tickets as temporary credentials. Avoid logging ticket query strings, and keep their lifetime short.
- Do not expose the code execution service directly to untrusted users until container isolation and resource limits are implemented.

---

## License

No license has been specified yet. Add a `LICENSE` file before distributing the project under an open-source license.
