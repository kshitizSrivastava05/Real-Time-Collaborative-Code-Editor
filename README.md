# co.lab — Real-Time Collaborative Code Editor

**Code together. Build together.**

co.lab is a real-time collaborative development environment where multiple users can work in the same coding workspace. It combines a collaborative code editor, synchronized whiteboard, room-based chat, file persistence, and code execution in one platform.

Built with React, FastAPI, PostgreSQL, Monaco Editor, and Yjs, co.lab is designed to make remote pair programming and collaborative coding easier.

---

## Table of Contents

- [Features](#features)
- [Tech Stack](#tech-stack)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Prerequisites](#prerequisites)
- [Local Setup](#local-setup)
- [Running co.lab](#running-colab)
- [Testing Collaboration Using Two Windows](#testing-collaboration-using-two-windows)
- [Testing Persistence](#testing-persistence)
- [Testing Code Execution](#testing-code-execution)
- [Security](#security)
- [Future Improvements](#future-improvements)

---
## Screenshots

### Landing Page
![Landing Page](assets/screenshots/landing-page.png)

### Authentication
| Sign In | Sign Up |
|---|---|
| ![Sign In](assets/screenshots/sign-in.png) | ![Sign Up](assets/screenshots/sign-up.png) |

### Workspace Dashboard
![Dashboard](assets/screenshots/dashboard.png)

### Collaborative Editor
![Collaborative Editor](assets/screenshots/collaborative-editor.png)

### Real-Time Chat
![Chat](assets/screenshots/realtime-chat.png)

### Collaborative Whiteboard
![Whiteboard](assets/screenshots/whiteboard.png)

---

## Features

### 1. Real-Time Collaborative Code Editor
- Monaco Editor integration for a familiar coding experience.
- Real-time synchronization using Yjs and WebSockets.
- CRDT-based synchronization to handle concurrent edits.
- Live cursor and participant presence synchronization.
- Multiple users can edit the same workspace simultaneously.

### 2. Workspace and Room Management
- Create named collaborative rooms.
- Join existing rooms using room access.
- View rooms you have created or saved.
- Rename rooms locally.
- Room owners can delete their rooms.
- Participants can remove joined rooms from their saved list.
- Room access is protected through authentication and authorization.

### 3. Persistent Files and Workspace
- PostgreSQL-backed persistence for editor content.
- Workspace content can be restored when users return to a room.
- Data remains available after restarting the backend, subject to the configured database and persistence implementation.

### 4. Real-Time Chat
- Room-based messaging.
- Messages are synchronized between room participants.
- Chat history is stored persistently in PostgreSQL.
- Previous messages are restored when a user reopens a room.
- Protected chat-history retrieval.

### 5. Collaborative Whiteboard
- Integrated whiteboard using tldraw.
- Real-time synchronization through Yjs.
- Multiple participants can collaborate on the same whiteboard.
- Whiteboard state is persisted for later restoration.

### 6. Authentication and Authorization
- User registration and login.
- JWT-based authentication.
- Protected routes on the frontend.
- Authenticated API access.
- Room ownership and membership validation.

### 7. Code Execution
- Execute supported programming languages using Docker.
- Currently supported languages:
  - Python
  - Java
  - C
  - C++
- Execution is performed in isolated Docker containers with resource and permission restrictions.

---

## Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| Code Editor | Monaco Editor |
| Real-Time Synchronization | Yjs, y-websocket, y-monaco |
| Whiteboard | tldraw |
| Backend | Python, FastAPI |
| Database | PostgreSQL |
| ORM | SQLAlchemy |
| Database Migrations | Alembic |
| Authentication | JWT |
| Communication | REST APIs, WebSockets |
| Code Execution | Docker |
| Version Control | Git, GitHub |

---

## Architecture

co.lab uses a client-server architecture.

```text
                 USER 1                 USER 2
                   |                      |
                   v                      v
            +-------------+        +-------------+
            | React Client|        | React Client|
            | Monaco      |        | Monaco      |
            | Whiteboard  |        | Whiteboard  |
            | Chat        |        | Chat        |
            +------+------+        +------+------+
                   |                      |
                   +----------+-----------+
                              |
                 REST API / WebSocket
                              |
                              v
                  +----------------------+
                  |     FastAPI Server   |
                  |                      |
                  | Authentication      |
                  | Room Management     |
                  | Yjs WebSocket Server|
                  | Chat                 |
                  | Code Execution      |
                  +----------+-----------+
                             |
                             v
                    +------------------+
                    |   PostgreSQL     |
                    |                  |
                    | Users            |
                    | Rooms            |
                    | Persistent Files |
                    | Chat History     |
                    +------------------+
```

### Real-Time Synchronization

Yjs provides CRDT-based synchronization. Changes made by one participant are propagated to other connected participants through WebSockets.

### Persistence

PostgreSQL stores application data, including workspace content and chat history. This allows users to restore their workspace and previous conversations after reconnecting.

---

## Project Structure

```text
co.lab/
│
├── Backend/
│   ├── app/
│   │   ├── chat/
│   │   │   ├── manager.py
│   │   │   ├── models.py
│   │   │   └── router.py
│   │   │
│   │   ├── execution/
│   │   │   └── router.py
│   │   │
│   │   ├── rooms/
│   │   │   ├── controller.py
│   │   │   ├── dtos.py
│   │   │   ├── models.py
│   │   │   └── router.py
│   │   │
│   │   ├── routes/
│   │   │   └── auth.py
│   │   │
│   │   ├── services/
│   │   │
│   │   ├── user/
│   │   │   ├── controller.py
│   │   │   ├── dtos.py
│   │   │   ├── models.py
│   │   │   └── router.py
│   │   │
│   │   ├── utils/
│   │   │   ├── constant.py
│   │   │   ├── db.py
│   │   │   ├── helpers.py
│   │   │   ├── mail.py
│   │   │   └── setting.py
│   │   │
│   │   ├── websockets/
│   │   │   ├── models.py
│   │   │   ├── room_validation.py
│   │   │   ├── server.py
│   │   │   └── ystore.py
│   │   │
│   │   └── main.py
│   │
│   └── requirements.txt
│
├── Frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── App.css
│   │   │   └── App.jsx
│   │   │
│   │   ├── components/
│   │   │   └── ProtectedRoute.jsx
│   │   │
│   │   ├── context/
│   │   │   └── AuthContext.jsx
│   │   │
│   │   ├── pages/
│   │   │   ├── Landing.jsx
│   │   │   ├── LandingFeatures.css
│   │   │   ├── SignIn.jsx
│   │   │   └── SignUp.jsx
│   │   │
│   │   ├── services/
│   │   │   └── auth.js
│   │   │
│   │   ├── AppRoutes.jsx
│   │   └── main.jsx
│   │
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js
│
├── migrations/
│   ├── versions/
│   ├── env.py
│   └── script.py.mako
│
├── alembic.ini
├── .gitignore
├── README.md
└── TIL.md
```

---

## Prerequisites

Install the following before running the project:

1. **Python 3.12 recommended**
2. **Node.js and npm**
3. **PostgreSQL**
4. **Docker Desktop** — required for code execution.
5. **Git**

Verify your installations:

```bash
python --version
node --version
npm --version
psql --version
docker --version
```

Make sure Docker Desktop is running before testing code execution.

---

## Local Setup

### 1. Clone the repository

```bash
git clone https://github.com/kshitizSrivastava05/Real-Time-Collaborative-Code-Editor.git

cd Real-Time-Collaborative-Code-Editor
```

### 2. Backend Setup

Open a terminal and navigate to the Backend directory:

```bash
cd Backend
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate it on Windows PowerShell:

```powershell
.\.venv\Scripts\Activate.ps1
```

Install the dependencies:

```bash
python -m pip install -r requirements.txt
```

### 3. Configure Environment Variables

Create a `.env` file inside the `Backend` directory.

Add your PostgreSQL connection string using the variable expected by the backend settings:

```env
DB_CONNECTION=postgresql+psycopg://USERNAME:PASSWORD@localhost:5432/colab_db
```

Replace the username, password, and database name with your local PostgreSQL credentials.

Create the database in PostgreSQL:

```sql
CREATE DATABASE colab_db;
```

Make sure the database connection string and PostgreSQL database are configured correctly before starting the backend.

**Important:** Never commit your actual `.env` file or database credentials to GitHub.

### 4. Database Migrations

From the project root, activate the backend virtual environment if it is not already active.

If the repository contains the required Alembic migration revisions, apply them with:

```bash
alembic upgrade head
```

Run this from the project root, where `alembic.ini` is located.

### 5. Start the Backend

Navigate to the Backend directory:

```bash
cd Backend
```

Start FastAPI:

```bash
python -m uvicorn app.main:app --reload
```

The backend should be available at:

```text
http://127.0.0.1:8000
```

FastAPI interactive API documentation:

```text
http://127.0.0.1:8000/docs
```

Keep this terminal running.

### 6. Frontend Setup

Open a **new terminal** and navigate to the Frontend directory:

```bash
cd Frontend
```

Install dependencies:

```bash
npm install
```

Configure the frontend environment variables, if required by the existing frontend configuration. Use the API URL expected by the frontend code and point it to your local FastAPI server.

Start the Vite development server:

```bash
npm run dev
```

Open the local URL printed by Vite, usually:

```text
http://localhost:5173
```

You should now be able to access co.lab locally.

---

## Running co.lab

For normal development, keep these services running:

| Service | Command | Purpose |
|---|---|---|
| PostgreSQL | Start PostgreSQL service | Persistent application data |
| Docker Desktop | Start Docker Desktop | Code execution |
| Backend | `python -m uvicorn app.main:app --reload` | API and WebSocket server |
| Frontend | `npm run dev` | React application |

Run the backend and frontend in separate terminals.

---

## Testing Collaboration Using Two Windows

One of the most important features of co.lab is real-time collaboration.

You can test it locally using two separate browser windows.

### Step 1: Start the project

Make sure PostgreSQL, Docker Desktop, FastAPI, and the React development server are running.

### Step 2: Open the first browser window

Open:

```text
http://localhost:5173
```

Register or sign in with your first account.

Create a new collaborative room.

### Step 3: Open the second browser window

Open an incognito/private browser window.

Navigate to the same local frontend URL:

```text
http://localhost:5173
```

Register or sign in with a second account.

Join the room created in the first window. Use the same room, not a newly created room.

### Step 4: Test real-time editor synchronization

- Type some code in the first window.
- Check whether the changes appear in the second window.
- Now type in the second window.
- Verify that the first window receives the changes.
- Move the cursor and make a selection to verify participant cursor synchronization.

### Step 5: Test chat synchronization

- Send a message from the first window.
- Verify that it appears in the second window.
- Reply from the second window.
- Verify that the first window receives the reply.

### Step 6: Test whiteboard synchronization

- Draw something in the first window.
- Check whether it appears in the second window.
- Make another change from the second window.
- Verify that both participants see the updated whiteboard.

### Step 7: Test room participation

- Verify that both participants appear in the room.
- Check that each participant can access the shared workspace.
- Verify room ownership and access restrictions using the two accounts.

<details>
<summary>Expected results</summary>

| Test | Expected result |
|---|---|
| Editor synchronization | Changes appear in both windows |
| Cursor synchronization | Remote participant cursor is visible |
| Chat synchronization | Messages appear in both windows |
| Whiteboard synchronization | Drawings update in both windows |
| Participant presence | Both participants are visible |
| Room authorization | Unauthorized users cannot access protected room resources |

</details>

**Why use an incognito window?**

A normal and incognito window have separate browser storage sessions. This lets you test two different authenticated users on the same computer without their login sessions interfering with each other.

---

## Testing Persistence

Real-time synchronization and persistence are different things. A feature can synchronize between connected users without necessarily saving its data for future sessions.

Use the following tests to verify persistence.

### 1. Editor and Whiteboard Persistence

1. Open a room.
2. Add some code to the editor.
3. Draw something on the whiteboard.
4. Wait for the changes to be saved.
5. Close the room.
6. Reopen the same room.
7. Verify that the editor content and whiteboard state are restored.

### 2. Chat History Persistence

1. Open a room.
2. Send a few chat messages.
3. Stop the FastAPI backend.
4. Start the backend again.
5. Reopen the same room.
6. Open the chat panel.
7. Verify that previous messages are still available.

The protected chat-history endpoint is:

```http
GET /rooms/{room_id}/messages?limit=50
```

The endpoint requires the appropriate authentication and room access.

### 3. Database Verification

You can also inspect PostgreSQL directly to verify that chat records are stored:

```sql
SELECT * FROM chat_messages;
```

The database should contain the messages sent during your test.

---

## Testing Code Execution

Docker must be installed and running before testing this feature.

1. Open a collaborative room.
2. Write a program in the editor.
3. Select the supported programming language.
4. Execute the program.
5. Verify the output in the execution panel.

Supported languages:

| Language | Extension |
|---|---|
| Python | `.py` |
| Java | `.java` |
| C | `.c` |
| C++ | `.cpp` |

Try simple programs first to verify that the execution environment is configured correctly.

---

## Security

Security considerations implemented in the project include:

- JWT-based authentication.
- Protected frontend routes.
- Authenticated backend endpoints.
- Room ownership and membership validation.
- Unauthorized room access rejection.
- Docker-based code execution isolation.
- Execution resource limits.
- Disabled container network access.
- Restricted container capabilities and permissions.

**Note:** The Docker execution environment is designed for this project and local development. It should undergo additional security review and hardening before being exposed to untrusted users in a public production environment.

---

## Future Improvements

Potential areas for further development:

- Shared terminal synchronization across participants.
- More advanced workspace and file management.
- Improved collaboration and presence indicators.
- Additional programming language support.
- Enhanced execution feedback and debugging tools.
- Production deployment and infrastructure hardening.
- Automated testing and CI/CD integration.

---

## Learning Outcomes

Developing co.lab involved working with several practical software engineering concepts:

- Building a full-stack application using React and FastAPI.
- Designing REST APIs and WebSocket communication.
- Implementing JWT authentication and authorization.
- Working with PostgreSQL and SQLAlchemy.
- Understanding CRDTs and real-time collaboration using Yjs.
- Integrating Monaco Editor and tldraw.
- Implementing persistent application data.
- Running code in Docker containers.
- Debugging frontend-backend integration and synchronization issues.

---

## Author

**Kshitiz Srivastava**

B.Tech — Computer Science and Engineering (AI & ML)

**GitHub:** [kshitizSrivastava05](https://github.com/kshitizSrivastava05)

**Project Repository:** [Real-Time-Collaborative-Code-Editor](https://github.com/kshitizSrivastava05/Real-Time-Collaborative-Code-Editor)

---

*co.lab — A shared space for collaborative coding.*