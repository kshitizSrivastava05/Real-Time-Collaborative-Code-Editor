
import { useEffect, useRef, useState } from "react";
import "./App.css";
import { useAuth } from "../context/AuthContext.jsx";
import { Editor } from "@monaco-editor/react";
import { Tldraw } from "tldraw";
import "tldraw/tldraw.css";
import * as Y from "yjs";
import { WebsocketProvider } from "y-websocket";
import { MonacoBinding } from "y-monaco";
import { removeAwarenessStates } from "y-protocols/awareness.js";
import {
  Code2,
  PlusSquare,
  Copy,
  ArrowLeft,
  Check,
  Circle,
  FileCode2,
  Trash2,
  Shapes,
  Plus,
  Play,
  TerminalSquare,
  X,
  LoaderCircle,
  Users,
  MessageSquare,
  Send,
  Moon,
  Sun,
  LogOut,
  UserRound,
  Mail,
  AtSign,
  Save,
} from "lucide-react";

function destroyMonacoBinding(bindingRef) {
  const binding = bindingRef.current;
  if (!binding) return;

  bindingRef.current = null;
  binding.destroy();
}

function SyncedWhiteboard({ ydoc }) {
  const cleanupRef = useRef(null);

  const handleMount = (editor) => {
    cleanupRef.current?.();

    

    const sharedRecords = ydoc.getMap("whiteboard");
    const isDocumentRecord = (record) =>
      record.typeName !== "instance" &&
      record.typeName !== "instance_page_state" &&
      record.typeName !== "camera";

    const applyRemoteRecords = (records) => {
      editor.store.mergeRemoteChanges(() => {
        const toPut = [];
        const toRemove = [];

        records.forEach((change, id) => {
          if (change.action === "delete") {
            toRemove.push(id);
          } else if (change.value) {
            toPut.push(change.value);
          }
        });

        if (toRemove.length) editor.store.remove(toRemove);
        if (toPut.length) editor.store.put(toPut);
      });
    };

    // Load existing shared canvas records, or seed a new room's canvas.
    if (sharedRecords.size > 0) {
      const initialRecords = new Map(
        Array.from(sharedRecords.entries()).map(([id, value]) => [
          id,
          { action: "put", value },
        ])
      );
      applyRemoteRecords(initialRecords);
    } else {
      const initialRecords = editor.store
        .allRecords()
        .filter(isDocumentRecord);

      ydoc.transact(() => {
        initialRecords.forEach((record) => {
          sharedRecords.set(record.id, record);
        });
      });
    }

    const handleSharedRecords = (event, transaction) => {
      if (transaction.local) return;

      const changes = new Map();

      for (const [id, change] of event.changes.keys) {
        const isDeleted = change.action === "delete";

        changes.set(id, {
          action: isDeleted ? "delete" : "put",
          value: isDeleted ? null : sharedRecords.get(id),
        });
      }

      applyRemoteRecords(changes);
    };

    sharedRecords.observe(handleSharedRecords);

    const stopListening = editor.store.listen(
      ({ changes }) => {
        ydoc.transact(() => {
          Object.entries(changes.added).forEach(([id, record]) => {
            if (isDocumentRecord(record)) sharedRecords.set(id, record);
          });

          Object.entries(changes.updated).forEach(([id, pair]) => {
            const record = pair[1];
            if (isDocumentRecord(record)) sharedRecords.set(id, record);
          });

          Object.keys(changes.removed).forEach((id) => {
            sharedRecords.delete(id);
          });
        });
      },
      { scope: "document", source: "user" }
    );

    cleanupRef.current = () => {
      stopListening();
      sharedRecords.unobserve(handleSharedRecords);
    };
  };

  useEffect(() => {
    return () => cleanupRef.current?.();
  }, []);

  return <Tldraw onMount={handleMount} />;
}




const GUEST_IDENTITY_KEY = "colab.guestIdentity.v1";

function buildRemoteCursorStyles(participants) {
  return participants
    .map((participant) => {
      const clientId = Number(participant.clientId);
      if (!Number.isSafeInteger(clientId) || clientId < 0) return "";

      const color = /^#[0-9a-fA-F]{6}$/.test(participant.color)
        ? participant.color
        : "#64748B";

      const safeName = String(participant.name || "Collaborator")
        .replace(/[^a-zA-Z0-9 _.-]/g, "")
        .slice(0, 32) || "Collaborator";

      const cursorClass = `.yRemoteSelectionHead-${clientId}`;
      const selectionClass = `.yRemoteSelection-${clientId}`;

      return `
        ${selectionClass} {
          background-color: ${color}38;
          border-bottom: 1px solid ${color}88;
          border-radius: 2px;
        }

        ${cursorClass} {
          position: absolute;
          box-sizing: border-box;
          height: 100%;
          border-left: 2px solid ${color};
          border-top: 1px solid ${color};
          border-bottom: 1px solid ${color};
          pointer-events: none;
          z-index: 10;
        }

        ${cursorClass}::after {
          content: "${safeName}";
          position: absolute;
          left: -2px;
          top: -19px;
          max-width: 150px;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
          border-radius: 3px 3px 3px 0;
          padding: 2px 6px;
          background: ${color};
          color: #ffffff;
          font: 600 10px/14px Inter, ui-sans-serif, system-ui, sans-serif;
          letter-spacing: 0.01em;
          pointer-events: none;
          z-index: 20;
        }
      `;
    })
    .join("\n");
}

function getGuestIdentity() {
  try {
    const savedIdentity = sessionStorage.getItem(GUEST_IDENTITY_KEY);
    if (savedIdentity) {
      return JSON.parse(savedIdentity);
    }
  } catch {
    // Continue by creating a temporary identity.
  }

  const colors = [
    "#2563EB",
    "#7C3AED",
    "#0F766E",
    "#C2410C",
    "#BE185D",
    "#4D7C0F",
  ];

  const randomId =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const identity = {
    id: `guest-${randomId}`,
    name: `Guest ${Math.floor(1000 + Math.random() * 9000)}`,
    color: colors[Math.floor(Math.random() * colors.length)],
  };

  try {
    sessionStorage.setItem(GUEST_IDENTITY_KEY, JSON.stringify(identity));
  } catch {
    // Presence still works for this page session without storage.
  }

  return identity;
}


function getAccessToken() {
  const token = localStorage.getItem("colab_access_token");

  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }

  return token;
}

function getUserIdFromToken(token) {
  try {
    const encodedPayload = token.split(".")[1];
    if (!encodedPayload) return null;

    const base64 = encodedPayload
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const paddedBase64 = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const payload = JSON.parse(atob(paddedBase64));
    const userId = Number(payload.sub);

    return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
  } catch {
    return null;
  }
}

function getRoomRequestHeaders(json = false) {
  return {
    Authorization: `Bearer ${getAccessToken()}`,
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}


function getLanguageLabel(language) {
  const labels = {
    java: "Java",
    python: "Python",
    cpp: "C++",
    c: "C",
  };
  return labels[language] || language || "Plain Text";
}

function getMonacoLanguage(language) {
  // Monaco uses its C/C++ language service for both .c and .cpp files.
  return language === "c" ? "cpp" : language;
}

function App() {
  const { logout } = useAuth();
  const roomId = new URLSearchParams(window.location.search).get("room");

  const [roomValid, setRoomValid] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [editorReady, setEditorReady] = useState(false);
  const [yjsReady, setYjsReady] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState("Connecting");
  const [participants, setParticipants] = useState([]);
  const [dashboardView, setDashboardView] = useState("rooms");
  const [profileData, setProfileData] = useState(null);
  const [profileName, setProfileName] = useState("");
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [profileSuccess, setProfileSuccess] = useState("");
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [createdRooms, setCreatedRooms] = useState([]);
  const [savedRooms, setSavedRooms] = useState([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsLastUpdated, setRoomsLastUpdated] = useState(null);
  const [roomActionLoading, setRoomActionLoading] = useState("");
  const [joiningRoom, setJoiningRoom] = useState(false);
  const [joinRoomId, setJoinRoomId] = useState("");
  const [actionError, setActionError] = useState("");
  const [copied, setCopied] = useState(false);
  const [activeWorkspace, setActiveWorkspace] = useState("editor");
  const [editorTheme, setEditorTheme] = useState(() => {
    try {
      return localStorage.getItem("colab.editorTheme") === "vs-dark"
        ? "vs-dark"
        : "vs";
    } catch {
      return "vs";
    }
  });
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [terminalInput, setTerminalInput] = useState("");
  const [terminalOutput, setTerminalOutput] = useState("");
  const [executionStatus, setExecutionStatus] = useState("idle");
  const [isRunning, setIsRunning] = useState(false);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatStatus, setChatStatus] = useState("disconnected");
  const [chatError, setChatError] = useState("");
  const [chatConnectionVersion, setChatConnectionVersion] = useState(0);
  const [chatUserId, setChatUserId] = useState("");

  const [files, setFiles] = useState([]);

  const [activeFileId, setActiveFileId] = useState("main-file");
  const [showFileInput, setShowFileInput] = useState(false);
  const [newFileName, setNewFileName] = useState("");

  const editorRef = useRef(null);
  const monacoRef = useRef(null);
  const bindingRef = useRef(null);
  const modelsRef = useRef(new Map());
  const ydocRef = useRef(null);
  const providerRef = useRef(null);
  const guestIdentityRef = useRef(null);
  const executionSocketRef = useRef(null);
  const terminalOutputRef = useRef(null);
  const terminalInputRef = useRef(null);
  const chatSocketRef = useRef(null);
  const chatMessagesEndRef = useRef(null);
  const chatInputRef = useRef(null);
  const [editorFocused, setEditorFocused] = useState(false);

  const activeFile = files.find((file) => file.id === activeFileId);

  const handleDashboardLogout = () => {
    logout();
    window.location.replace("/signin");
  };

  // Load the signed-in account details for the dashboard profile page.
  useEffect(() => {
    if (roomId) return undefined;

    const controller = new AbortController();

    const loadProfile = async () => {
      setProfileLoading(true);
      setProfileError("");

      try {
        const response = await fetch("http://127.0.0.1:8000/user/is_auth", {
          headers: getRoomRequestHeaders(),
          cache: "no-store",
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          throw new Error(
            typeof data.detail === "string"
              ? data.detail
              : `Could not load your profile (${response.status}).`
          );
        }

        const user = data.user || data;
        setProfileData(user);
        setProfileName(String(user.name || ""));
      } catch (error) {
        if (error.name !== "AbortError") {
          setProfileError(error.message || "Unable to load your profile.");
        }
      } finally {
        if (!controller.signal.aborted) setProfileLoading(false);
      }
    };

    loadProfile();
    return () => controller.abort();
  }, [roomId]);

  const handleSaveProfile = async (event) => {
    event.preventDefault();

    const cleanName = profileName.trim();
    if (cleanName.length < 2 || cleanName.length > 100) {
      setProfileError("Name must contain between 2 and 100 characters.");
      setProfileSuccess("");
      return;
    }

    setProfileSaving(true);
    setProfileError("");
    setProfileSuccess("");

    try {
      const response = await fetch("http://127.0.0.1:8000/user/profile", {
        method: "PATCH",
        headers: getRoomRequestHeaders(true),
        body: JSON.stringify({ name: cleanName }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const detail = Array.isArray(data.detail)
          ? data.detail.map((item) => item.msg || JSON.stringify(item)).join(" ")
          : data.detail;
        throw new Error(
          typeof detail === "string"
            ? detail
            : `Could not update your profile (${response.status}).`
        );
      }

      const updatedUser = data.user || data;
      setProfileData(updatedUser);
      setProfileName(String(updatedUser.name || cleanName));
      setProfileSuccess("Your name has been updated successfully.");
    } catch (error) {
      setProfileError(error.message || "Unable to save your profile.");
    } finally {
      setProfileSaving(false);
    }
  };

  useEffect(() => {
    try {
      localStorage.setItem("colab.editorTheme", editorTheme);
    } catch {
      // The editor theme still works for this session if storage is unavailable.
    }
  }, [editorTheme]);

  const handleCreateFile = () => {
    const name = newFileName.trim();

    if (!name) {
      setActionError("Please enter a file name.");
      return;
    }

    if (/[\\/:*?"<>|]/.test(name)) {
      setActionError("The file name contains invalid characters.");
      return;
    }

    const sharedFiles = ydocRef.current?.getMap("files");
    if (!sharedFiles) {
      setActionError("The room is not connected yet. Please try again.");
      return;
    }

    const duplicateName = Array.from(sharedFiles.values()).some(
      (file) => file.name.toLowerCase() === name.toLowerCase()
    );

    if (duplicateName) {
      setActionError("A file with this name already exists.");
      return;
    }

    const extension = name.includes(".")
      ? name.split(".").pop().toLowerCase()
      : "";

    const languageMap = {
      py: "python",
      java: "java",
      cpp: "cpp",
      c: "c",
    };

    const language = languageMap[extension];

    if (!language) {
      setActionError(
        "Supported files: .java, .py, .cpp and .c. Please use one of these extensions."
      );
      return;
    }

    const newFile = {
      id: crypto.randomUUID(),
      name,
      language,
      content: "",
    };

    sharedFiles.set(newFile.id, {
      id: newFile.id,
      name: newFile.name,
      language: newFile.language,
    });
    setActiveFileId(newFile.id);
    setNewFileName("");
    setShowFileInput(false);
    setActionError("");
  };

  const handleDeleteFile = (fileId) => {
    const yfiles = ydocRef.current?.getMap("files");

    if (!yfiles || yfiles.size <= 1) return;

    const currentFiles = Array.from(yfiles.values());
    const fileIndex = currentFiles.findIndex((file) => file.id === fileId);

    if (fileIndex === -1) return;

    yfiles.delete(fileId);

    if (activeFileId === fileId) {
      const remainingFiles = Array.from(yfiles.values());
      const nextActiveIndex = Math.max(0, fileIndex - 1);
      setActiveFileId(remainingFiles[nextActiveIndex].id);
    }
  };


  const refreshRoomLists = async (showLoading = false) => {
    if (showLoading) setRoomsLoading(true);

    try {
      const headers = getRoomRequestHeaders();
      const [createdResponse, savedResponse] = await Promise.all([
        fetch("http://127.0.0.1:8000/rooms/created", {
          headers,
          cache: "no-store",
        }),
        fetch("http://127.0.0.1:8000/rooms/saved", {
          headers,
          cache: "no-store",
        }),
      ]);

      const [createdData, savedData] = await Promise.all([
        createdResponse.json().catch(() => ({})),
        savedResponse.json().catch(() => ({})),
      ]);

      if (!createdResponse.ok || !savedResponse.ok) {
        const errorMessage =
          createdData.detail ||
          savedData.detail ||
          `Could not load room lists (created: ${createdResponse.status}, saved: ${savedResponse.status}).`;
        throw new Error(errorMessage);
      }

      setCreatedRooms(
        Array.isArray(createdData.rooms) ? createdData.rooms : []
      );
      setSavedRooms(
        Array.isArray(savedData.rooms) ? savedData.rooms : []
      );
      setRoomsLastUpdated(new Date());
      setActionError("");

      return true;
    } catch (error) {
      setActionError(error.message || "Unable to refresh your room lists.");
      return false;
    } finally {
      if (showLoading) setRoomsLoading(false);
    }
  };

  const notifyRoomListsChanged = () => {
    try {
      localStorage.setItem(
        "colab.rooms.changed",
        `${Date.now()}-${Math.random().toString(16).slice(2)}`
      );
    } catch {
      // Cross-tab notification is an enhancement; periodic refresh still works.
    }
  };

  const handleCreateRoom = async (event) => {
    event?.preventDefault();

    const roomName = newRoomName.trim();
    if (!roomName) {
      setActionError("Give this room a name first.");
      return;
    }

    try {
      setCreatingRoom(true);
      setActionError("");

      const response = await fetch("http://127.0.0.1:8000/rooms/", {
        method: "POST",
        headers: getRoomRequestHeaders(true),
        body: JSON.stringify({ name: roomName }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.detail || "Unable to create room.");
      }

      await refreshRoomLists();
      notifyRoomListsChanged();
      window.location.href = `/workspace?room=${encodeURIComponent(data.room_id)}`;
    } catch (error) {
      setActionError(error.message || "Something went wrong.");
      setCreatingRoom(false);
    }
  };

  const handleJoinRoom = async (event) => {
    event.preventDefault();

    const id = joinRoomId.trim();
    if (!id) {
      setActionError("Please enter a room ID.");
      return;
    }

    try {
      setJoiningRoom(true);
      setActionError("");

      const response = await fetch(
        `http://127.0.0.1:8000/rooms/${encodeURIComponent(id)}/join`,
        {
          method: "POST",
          headers: getRoomRequestHeaders(),
        }
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          data.detail || "Room not found. Check the room ID and try again."
        );
      }

      await refreshRoomLists();
      notifyRoomListsChanged();
      window.location.href = `/workspace?room=${encodeURIComponent(id)}`;
    } catch (error) {
      setActionError(error.message || "Unable to join this room.");
      setJoiningRoom(false);
    }
  };

  const handleOpenRoom = (room) => {
    window.location.href = `/workspace?room=${encodeURIComponent(room.room_id)}`;
  };

  const handleDeleteOwnedRoom = async (room) => {
    const confirmed = window.confirm(
      `Delete "${room.name}" permanently? This deletes the source room for everyone and cannot be undone.`
    );
    if (!confirmed) return;

    setRoomActionLoading(room.room_id);
    setActionError("");

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/rooms/${encodeURIComponent(room.room_id)}`,
        {
          method: "DELETE",
          headers: getRoomRequestHeaders(),
        }
      );

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.detail || "The server could not delete this room.");
      }

      await refreshRoomLists();
      notifyRoomListsChanged();
    } catch (error) {
      setActionError(error.message || "Unable to delete this room.");
    } finally {
      setRoomActionLoading("");
    }
  };

  const handleRemoveSavedRoom = async (room) => {
    const confirmed = window.confirm(
      `Remove "${room.name}" from your Saved Rooms? The room will remain available to its owner and other members.`
    );
    if (!confirmed) return;

    setRoomActionLoading(room.room_id);
    setActionError("");

    try {
      const response = await fetch(
        `http://127.0.0.1:8000/rooms/${encodeURIComponent(room.room_id)}/saved`,
        {
          method: "DELETE",
          headers: getRoomRequestHeaders(),
        }
      );

      const body = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(body.detail || "Unable to remove this saved room.");
      }

      await refreshRoomLists();
      notifyRoomListsChanged();
    } catch (error) {
      setActionError(error.message || "Unable to remove this saved room.");
    } finally {
      setRoomActionLoading("");
    }
  };

  const handleSendChatMessage = (event) => {
    event?.preventDefault();

    const content = chatDraft.trim();
    const socket = chatSocketRef.current;

    if (!content || !socket || socket.readyState !== WebSocket.OPEN) {
      return;
    }

    socket.send(
      JSON.stringify({
        type: "message",
        content,
      })
    );

    setChatDraft("");
    chatInputRef.current?.focus();
  };

  const handleChatInputKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSendChatMessage();
    }
  };

  const reconnectChat = () => {
    const socket = chatSocketRef.current;
    if (socket) {
      socket.close();
      chatSocketRef.current = null;
    }

    setChatStatus("connecting");
    setChatError("");
    setChatConnectionVersion((version) => version + 1);
  };

  const handleBackHome = () => {
    const socket = chatSocketRef.current;
    if (socket) socket.close(1000, "Leaving room");

    // The public landing page is `/`; the protected room dashboard is `/workspace`.
    // Keep the user inside the authenticated app when leaving an individual room.
    window.location.href = "/workspace";
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(roomId);
      setCopied(true);
      setActionError("");

      setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setActionError("Unable to copy room ID. Please copy it manually.");
    }
  };

  // Keep the active terminal line visible while output or user input changes.
  useEffect(() => {
    const terminal = terminalOutputRef.current;
    if (terminal) {
      terminal.scrollTop = terminal.scrollHeight;
    }
  }, [terminalOutput, terminalInput]);

  // The inline input is mounted only after the execution socket is ready.
  // Focus it after React renders so the terminal caret is immediately visible.
  useEffect(() => {
    if (terminalOpen && isRunning && executionStatus === "running") {
      terminalInputRef.current?.focus();
    }
  }, [terminalOpen, isRunning, executionStatus]);

  useEffect(() => {
    if (roomId) return;

    let cancelled = false;
    let requestInProgress = false;

    const loadRoomLists = async (showLoading = false) => {
      if (requestInProgress || cancelled) return;
      requestInProgress = true;

      if (showLoading) setRoomsLoading(true);

      try {
        const headers = getRoomRequestHeaders();
        const [createdResponse, savedResponse] = await Promise.all([
          fetch("http://127.0.0.1:8000/rooms/created", {
            headers,
            cache: "no-store",
          }),
          fetch("http://127.0.0.1:8000/rooms/saved", {
            headers,
            cache: "no-store",
          }),
        ]);

        const [createdData, savedData] = await Promise.all([
          createdResponse.json().catch(() => ({})),
          savedResponse.json().catch(() => ({})),
        ]);

        if (!createdResponse.ok || !savedResponse.ok) {
          throw new Error(
            createdData.detail ||
              savedData.detail ||
              `Room list request failed (created: ${createdResponse.status}, saved: ${savedResponse.status}).`
          );
        }

        if (!cancelled) {
          setCreatedRooms(
            Array.isArray(createdData.rooms) ? createdData.rooms : []
          );
          setSavedRooms(
            Array.isArray(savedData.rooms) ? savedData.rooms : []
          );
          setRoomsLastUpdated(new Date());
          setActionError("");
        }
      } catch (error) {
        if (!cancelled) {
          setActionError(error.message || "Unable to load your rooms.");
        }
      } finally {
        requestInProgress = false;
        if (showLoading && !cancelled) setRoomsLoading(false);
      }
    };

    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        loadRoomLists(false);
      }
    };

    const refreshAfterLocalChange = () => loadRoomLists(false);

    loadRoomLists(true);

    // Keep the landing page in sync with joins/removals/deletions from other
    // tabs, browser profiles, or collaborators. Polling also covers other
    // browsers where BroadcastChannel/storage events cannot be shared.
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        loadRoomLists(false);
      }
    }, 3000);

    window.addEventListener("focus", refreshWhenVisible);
    window.addEventListener("storage", refreshAfterLocalChange);
    window.addEventListener("colab:rooms-changed", refreshAfterLocalChange);
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshWhenVisible);
      window.removeEventListener("storage", refreshAfterLocalChange);
      window.removeEventListener("colab:rooms-changed", refreshAfterLocalChange);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [roomId]);

  useEffect(() => {
    if (!roomId) {
      setRoomValid(false);
      setIsValidating(false);
      return;
    }

    const controller = new AbortController();

    const validateRoom = async () => {
      try {
        setIsValidating(true);

        const response = await fetch(
          `http://127.0.0.1:8000/rooms/${encodeURIComponent(roomId)}`,
          { signal: controller.signal }
        );

        if (!response.ok) {
          throw new Error("Room not found");
        }

        setRoomValid(true);
        setActionError("");
      } catch (error) {
        if (error.name !== "AbortError") {
          setRoomValid(false);
          setActionError("Room not found. Please check the room ID.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsValidating(false);
        }
      }
    };

    validateRoom();

    return () => controller.abort();
  }, [roomId]);

  const handleEditorMount = (editor, monacoInstance) => {
    editorRef.current = editor;
    monacoRef.current = monacoInstance;

    editor.onDidFocusEditorText(() => {
      setEditorFocused(true);
    });

    editor.onDidBlurEditorText(() => {
      setEditorFocused(false);
    });

    setEditorReady(true);
  };

  const appendTerminalOutput = (text) => {
    if (!text) return;
    setTerminalOutput((current) => current + text);
  };

  const stopExecution = (closeSocket = false) => {
    const socket = executionSocketRef.current;

    // Stop is a room-wide action. Closing this participant's socket alone
    // must never stop the shared process.
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "stop" }));
    }

    if (closeSocket && socket) {
      socket.close();
      executionSocketRef.current = null;
    }
  };

  const handleRunCode = () => {
    const language = activeFile?.language;
    const supportedLanguages = ["java", "python", "cpp", "c"];

    setTerminalOpen(true);
    setTerminalOutput("");
    setTerminalInput("");

    if (!roomId) {
      appendTerminalOutput("[Execution] Open a room before running code.\n");
      setExecutionStatus("error");
      return;
    }

    if (!supportedLanguages.includes(language)) {
      appendTerminalOutput(
        `Unsupported file language. Use Java, Python, C++ or C.\n`
      );
      setExecutionStatus("error");
      return;
    }

    const sourceExtension = activeFile?.name?.split(".").pop()?.toLowerCase();
    const expectedExtension = {
      java: "java",
      python: "py",
      cpp: "cpp",
      c: "c",
    }[language];

    if (sourceExtension !== expectedExtension) {
      appendTerminalOutput(
        `The ${getLanguageLabel(language)} runner requires a .${expectedExtension} file.\n`
      );
      setExecutionStatus("error");
      return;
    }

    const currentCode = editorRef.current?.getValue();
    if (!currentCode?.trim()) {
      appendTerminalOutput("There is no code to run.\n");
      setExecutionStatus("error");
      return;
    }

    let accessToken;
    try {
      accessToken = getAccessToken();
    } catch (error) {
      appendTerminalOutput(`\n[Authentication] ${error.message}\n`);
      setExecutionStatus("error");
      setIsRunning(false);
      return;
    }

    // Replacing a local subscription must not send Stop: the process belongs
    // to the room, not to this browser tab.
    const previousSocket = executionSocketRef.current;
    if (previousSocket) {
      previousSocket.close();
      executionSocketRef.current = null;
    }

    setIsRunning(true);
    setExecutionStatus("connecting");
    appendTerminalOutput(
      `[co.lab] Connecting to shared ${getLanguageLabel(language)} execution...\n`
    );

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socketUrl = `${protocol}//${window.location.hostname}:8000/execute/ws`;
    const socket = new WebSocket(socketUrl);
    executionSocketRef.current = socket;

    socket.onopen = () => {
      socket.send(
        JSON.stringify({
          type: "run",
          token: accessToken,
          room_id: roomId,
          language,
          filename: activeFile.name,
          code: currentCode,
        })
      );
      terminalInputRef.current?.focus();
    };

    socket.onmessage = (event) => {
      let message;
      try {
        message = JSON.parse(event.data);
      } catch {
        appendTerminalOutput(event.data);
        return;
      }

      if (message.type === "attached") {
        const active = ["starting", "running"].includes(message.status);
        setIsRunning(active);
        setExecutionStatus(
          message.status === "running" ? "running" :
          message.status === "starting" ? "connecting" :
          message.status === "finished" ? "finished" :
          message.status === "stopped" ? "stopped" :
          message.status === "error" ? "error" : "connecting"
        );
        if (message.message) appendTerminalOutput(`[co.lab] ${message.message}\n`);
        return;
      }

      if (message.type === "started") {
        setExecutionStatus("running");
        setIsRunning(true);
        return;
      }

      if (message.type === "output") {
        appendTerminalOutput(message.data || "");
        return;
      }

      if (message.type === "status") {
        if (message.message) appendTerminalOutput(`\n[co.lab] ${message.message}\n`);
        return;
      }

      if (message.type === "error") {
        appendTerminalOutput(`\n[Error] ${message.message || "Execution failed."}\n`);
        setExecutionStatus("error");
        setIsRunning(false);
        return;
      }

      if (message.type === "stopped") {
        setExecutionStatus("stopped");
        setIsRunning(false);
        return;
      }

      if (message.type === "exit") {
        appendTerminalOutput(
          `\n[Process exited with code ${message.exit_code}]` +
            (message.execution_time_ms != null
              ? ` (${message.execution_time_ms} ms)`
              : "") +
            "\n"
        );
        setExecutionStatus(message.exit_code === 0 ? "finished" : "error");
        setIsRunning(false);
      }
    };

    socket.onerror = () => {
      appendTerminalOutput(
        "\n[Connection error] Could not connect to the shared execution service. Check FastAPI and Docker.\n"
      );
      setExecutionStatus("error");
      setIsRunning(false);
    };

    socket.onclose = () => {
      if (executionSocketRef.current === socket) {
        executionSocketRef.current = null;
        setIsRunning(false);
        setExecutionStatus((current) =>
          current === "running" || current === "connecting"
            ? "disconnected"
            : current
        );
      }
    };
  };

  const handleTerminalInputKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();

      const socket = executionSocketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN || !isRunning) {
        return;
      }

      const line = terminalInput;
      socket.send(
        JSON.stringify({
          type: "stdin",
          data: `${line}\n`,
        })
      );

      // Echo the typed input into the same terminal stream, like a terminal.
      appendTerminalOutput(`${line}\n`);
      setTerminalInput("");
      return;
    }

    if (event.key.toLowerCase() === "c" && event.ctrlKey) {
      event.preventDefault();
      appendTerminalOutput("^C\n");
      stopExecution();
    }
  };

  const handleTerminalClose = () => {
    const socket = executionSocketRef.current;
    if (socket) {
      socket.close();
      executionSocketRef.current = null;
    }
    setIsRunning(false);
    setTerminalOpen(false);
  };

  useEffect(() => {
    if (!roomId || !roomValid || !chatOpen) {
      return;
    }

    let disposed = false;
    let token;
    let currentUserId;
    const guestIdentity = getGuestIdentity();

    try {
      token = getAccessToken();
      currentUserId = getUserIdFromToken(token);
    } catch (error) {
      setChatStatus("error");
      setChatError(error.message || "Please sign in to use room chat.");
      return;
    }

    if (!currentUserId) {
      setChatStatus("error");
      setChatError("Your login session is invalid. Please sign in again.");
      return;
    }

    setChatUserId(currentUserId);
    setChatStatus("connecting");
    setChatError("");
    setChatMessages([]);

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const socketUrl =
      `${protocol}//${window.location.hostname}:8000/ws/chat/` +
      `${encodeURIComponent(roomId)}`;

    const socket = new WebSocket(socketUrl);
    chatSocketRef.current = socket;

    socket.onopen = () => {
      if (disposed) return;

      // Send the JWT in the first WebSocket message instead of the URL.
      // This avoids exposing the token in query strings and access logs.
      socket.send(
        JSON.stringify({
          type: "authenticate",
          token,
          display_color: guestIdentity.color || "#64748B",
        })
      );
    };

    socket.onmessage = (event) => {
      if (disposed) return;

      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }

      if (payload.type === "history") {
        setChatMessages(
          Array.isArray(payload.messages) ? payload.messages : []
        );
        setChatStatus("connected");
        setChatError("");
        return;
      }

      if (payload.type === "message" && payload.message) {
        setChatMessages((current) => {
          if (current.some((item) => item.id === payload.message.id)) {
            return current;
          }

          return [...current, payload.message];
        });
        return;
      }

      if (payload.type === "error") {
        setChatStatus("error");
        setChatError(payload.message || "Chat error.");
      }
    };

    socket.onerror = () => {
      if (disposed) return;
      setChatStatus("error");
      setChatError(
        "Unable to connect to room chat. Check that the FastAPI chat router is registered."
      );
    };

    socket.onclose = (event) => {
      if (disposed) return;
      chatSocketRef.current = null;

      if (event.code === 1008) {
        setChatStatus("error");
        setChatError(
          event.reason || "Authentication failed or you are not a member of this room."
        );
        return;
      }

      setChatStatus("disconnected");
    };

    return () => {
      disposed = true;
      if (chatSocketRef.current === socket) {
        chatSocketRef.current = null;
      }
      if (
        socket.readyState === WebSocket.OPEN ||
        socket.readyState === WebSocket.CONNECTING
      ) {
        socket.close(1000, "Chat panel closed");
      }
    };
  }, [roomId, roomValid, chatOpen, chatConnectionVersion]);

  useEffect(() => {
    if (!chatOpen || !chatMessagesEndRef.current) return;

    chatMessagesEndRef.current.scrollIntoView({
      behavior: "smooth",
      block: "end",
    });
  }, [chatMessages, chatOpen]);

  useEffect(() => {
    if (!roomValid || !editorReady || !roomId) {
      return;
    }

    let disposed = false;
    let ydoc = null;
    let provider = null;
    let yfiles = null;
    let awareness = null;
    let syncParticipants = null;
    let syncFiles = null;
    let handleSync = null;
    let handleStatus = null;
    let removeCurrentAwareness = null;
    let ticketRefreshInterval = null;

    const requestYjsTicket = async () => {
      const token = getAccessToken();
      const response = await fetch(
        `http://127.0.0.1:8000/rooms/${encodeURIComponent(roomId)}/yjs-ticket`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const error = new Error(
          data.detail || `Yjs authentication failed (${response.status}).`
        );
        error.status = response.status;
        throw error;
      }

      if (typeof data.ticket !== "string" || !data.ticket) {
        throw new Error("The server did not return a valid Yjs ticket.");
      }

      return data.ticket;
    };

    // Read the authenticated account profile so Yjs presence uses the
    // registered name instead of a generated Guest label.
    const requestCurrentUserProfile = async () => {
      const token = getAccessToken();
      const userId = getUserIdFromToken(token);

      if (!userId) {
        throw new Error("Your login session is invalid. Please sign in again.");
      }

      const response = await fetch("http://127.0.0.1:8000/user/is_auth", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          typeof data.detail === "string"
            ? data.detail
            : `Could not load your profile (${response.status}).`
        );
      }

      const profile = data.user || data;
      const name = String(profile.name || profile.username || "").trim();

      if (!name) {
        throw new Error(
          "Your profile response does not contain a name. Check UserResponseSchema."
        );
      }

      return {
        id: `user-${userId}`,
        name,
      };
    };

    const connectYjs = async () => {
      try {
        setYjsReady(false);
        setConnectionStatus("Authenticating");
        setActionError("");

        // Fetch the room ticket and registered account name in parallel.
        const [ticket, currentUser] = await Promise.all([
          requestYjsTicket(),
          requestCurrentUserProfile(),
        ]);

        // The component may have unmounted while the requests were pending.
        if (disposed) return;

        ydoc = new Y.Doc();

        const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        const websocketUrl = `${protocol}//${window.location.hostname}:8000/ws`;

        // y-websocket appends params to /{roomId} and reuses updated params
        // whenever it establishes a new connection after a network interruption.
        provider = new WebsocketProvider(
          websocketUrl,
          roomId,
          ydoc,
          {
            params: { ticket },
          }
        );

        yfiles = ydoc.getMap("files");
        const legacyText = ydoc.getText("monaco");
        awareness = provider.awareness;
        const savedGuestIdentity = getGuestIdentity();
        const guestIdentity = {
          ...savedGuestIdentity,
          ...currentUser,
          sessionId:
            typeof crypto !== "undefined" && crypto.randomUUID
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          connectedAt: Date.now(),
        };
        guestIdentityRef.current = guestIdentity;

        awareness.setLocalStateField("user", guestIdentity);

        syncParticipants = () => {
          const participantsByUser = new Map();

          for (const [clientId, state] of awareness.getStates().entries()) {
            if (!state?.user?.id || !state?.user?.name) continue;

            const activity = state.activity || {};
            const participant = {
              clientId,
              id: state.user.id,
              name: state.user.name,
              color: state.user.color || "#64748B",
              activityLabel: activity.label || "In this room",
              connectedAt: Number(state.user.connectedAt) || 0,
            };

            const existing = participantsByUser.get(participant.id);
            const isCurrentClient = clientId === awareness.clientID;
            const existingIsCurrentClient =
              existing?.clientId === awareness.clientID;

            // A refresh creates a new Yjs clientID but retains the same account ID.
            // Prefer this page's own entry, otherwise keep the newest session entry.
            if (
              !existing ||
              isCurrentClient ||
              (!existingIsCurrentClient &&
                participant.connectedAt > existing.connectedAt)
            ) {
              participantsByUser.set(participant.id, participant);
            }
          }

          setParticipants(
            Array.from(participantsByUser.values()).sort((a, b) =>
              a.name.localeCompare(b.name)
            )
          );
        };

        awareness.on("change", syncParticipants);
        syncParticipants();

        let awarenessRemovedOnExit = false;
        removeCurrentAwareness = () => {
          if (awarenessRemovedOnExit) return;
          awarenessRemovedOnExit = true;

          removeAwarenessStates(
            awareness,
            [ydoc.clientID],
            "co.lab page exit"
          );
        };

        window.addEventListener("beforeunload", removeCurrentAwareness);
        window.addEventListener("pagehide", removeCurrentAwareness);

        ydocRef.current = ydoc;
        providerRef.current = provider;

        syncFiles = () => {
          const sharedFiles = Array.from(yfiles.values());

          setFiles(sharedFiles);

          setActiveFileId((currentActiveId) => {
            const stillExists = sharedFiles.some(
              (file) => file.id === currentActiveId
            );

            return stillExists
              ? currentActiveId
              : sharedFiles[0]?.id || "";
          });
        };

        yfiles.observe(syncFiles);

        handleSync = (isSynced) => {
          if (!isSynced) return;

          if (yfiles.size === 0) {
            yfiles.set("main-file", {
              id: "main-file",
              name: "Main.java",
              language: "java",
            });
          }

          const mainText = ydoc.getText("file:main-file");

          if (mainText.length === 0) {
            if (legacyText.length > 0) {
              mainText.insert(0, legacyText.toString());
            } else {
              mainText.insert(
                0,
                'public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from co.lab");\n    }\n}'
              );
            }
          }

          syncFiles();
          setYjsReady(true);
        };

        handleStatus = ({ status }) => {
          setConnectionStatus(
            status === "connected" ? "Connected" : "Disconnected"
          );
        };

        provider.on("sync", handleSync);
        provider.on("status", handleStatus);

        // Tickets expire after 60 seconds. Refresh every 30 seconds so the
        // provider has a valid ticket ready for any automatic reconnection.
        // Updating provider.params does not interrupt the current connection.
        ticketRefreshInterval = window.setInterval(async () => {
          if (disposed || !provider) return;

          try {
            const refreshedTicket = await requestYjsTicket();
            if (disposed || !provider) return;

            provider.params = {
              ...provider.params,
              ticket: refreshedTicket,
            };
          } catch (error) {
            if (disposed) return;

            // Authentication, membership removal, or room deletion is a
            // permanent failure: stop reconnect attempts immediately.
            if ([401, 403, 404].includes(error.status)) {
              provider?.disconnect();
              setConnectionStatus("Disconnected");
              setYjsReady(false);
              setActionError(
                error.message || "Yjs access is no longer authorized."
              );
              return;
            }

            // A temporary network/server error should not interrupt a working
            // connection. The next refresh attempt will try again.
            console.warn("Could not refresh the Yjs ticket:", error);
          }
        }, 30_000);
      } catch (error) {
        if (disposed) return;

        console.error("Unable to establish authenticated Yjs connection:", error);
        setConnectionStatus("Disconnected");
        setYjsReady(false);
        setActionError(
          error.message || "Unable to authenticate the collaborative workspace."
        );
      }
    };

    connectYjs();

    return () => {
      disposed = true;

      if (ticketRefreshInterval !== null) {
        window.clearInterval(ticketRefreshInterval);
      }

      if (provider && handleSync) {
        provider.off("sync", handleSync);
      }
      if (provider && handleStatus) {
        provider.off("status", handleStatus);
      }
      if (yfiles && syncFiles) {
        yfiles.unobserve(syncFiles);
      }
      if (awareness && syncParticipants) {
        awareness.off("change", syncParticipants);
      }

      if (removeCurrentAwareness) {
        window.removeEventListener("beforeunload", removeCurrentAwareness);
        window.removeEventListener("pagehide", removeCurrentAwareness);
        removeCurrentAwareness();
      }

      destroyMonacoBinding(bindingRef);

      modelsRef.current.forEach((model) => model.dispose());
      modelsRef.current.clear();

      provider?.destroy();
      ydoc?.destroy();

      setParticipants([]);
      guestIdentityRef.current = null;
      setEditorFocused(false);
      setYjsReady(false);
      ydocRef.current = null;
      providerRef.current = null;
    };
  }, [roomValid, editorReady, roomId]);

  useEffect(() => {
    if (!yjsReady || !providerRef.current || !activeFile) return;

    const awareness = providerRef.current.awareness;
    const activityLabel =
      activeWorkspace === "whiteboard"
        ? "Viewing whiteboard"
        : `${editorFocused ? "Editing" : "Viewing"} ${activeFile.name}`;

    awareness.setLocalStateField("activity", {
      workspace: activeWorkspace,
      fileId: activeWorkspace === "editor" ? activeFile.id : null,
      fileName: activeWorkspace === "editor" ? activeFile.name : null,
      mode:
        activeWorkspace === "editor" && editorFocused
          ? "editing"
          : "viewing",
      label: activityLabel,
    });
  }, [
    yjsReady,
    activeWorkspace,
    activeFileId,
    activeFile?.name,
    editorFocused,
  ]);

  useEffect(() => {
    if (
      !yjsReady ||
      !activeFileId ||
      !editorRef.current ||
      !ydocRef.current ||
      !monacoRef.current
    ) {
      return;
    }

    const editor = editorRef.current;
    const ydoc = ydocRef.current;
    const provider = providerRef.current;
    const file = ydoc.getMap("files").get(activeFileId);

    if (!file) return;

    const ytext = ydoc.getText(`file:${activeFileId}`);

    destroyMonacoBinding(bindingRef);

    let model = modelsRef.current.get(file.id);

    if (!model || model.isDisposed()) {
      model = monacoRef.current.editor.createModel(
        ytext.toString(),
        getMonacoLanguage(file.language || "plaintext"),
        monacoRef.current.Uri.parse(
          `inmemory://co-lab/${encodeURIComponent(file.id)}`
        )
      );
      modelsRef.current.set(file.id, model);
    } else {
      monacoRef.current.editor.setModelLanguage(
        model,
        getMonacoLanguage(file.language || "plaintext")
      );
    }

    editor.setModel(model);

    const binding = new MonacoBinding(
      ytext,
      model,
      new Set([editor]),
      provider.awareness
    );

    bindingRef.current = binding;

    return () => {
      if (bindingRef.current === binding) {
        bindingRef.current = null;
        binding.destroy();
      }
    };
  }, [yjsReady, activeFileId, roomId]);

  if (!roomId && dashboardView === "profile") {
    const displayName = profileData?.name || profileName || "Your profile";
    const initials = displayName.trim().charAt(0).toUpperCase() || "U";

    return (
      <main className="min-h-screen bg-[#F1EFE7] px-4 py-6 text-[#18191F] sm:px-6 sm:py-8">
        <div className="mx-auto max-w-4xl">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6D4CA] pb-4">
            <a href="/" className="inline-flex items-center gap-2 text-[#18191F] no-underline">
              <Code2 size={22} className="text-[#3547D0]" />
              <span className="text-xl font-extrabold tracking-[-1.5px]">co.lab</span>
              <span className="mb-[-7px] h-2 w-2 bg-[#3547D0]" />
            </a>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setDashboardView("rooms");
                  setProfileError("");
                  setProfileSuccess("");
                }}
                className="inline-flex items-center gap-2 border border-[#D6D4CA] bg-white px-3 py-2 text-xs font-semibold text-[#656674] transition hover:border-[#3547D0] hover:text-[#3547D0]"
              >
                <ArrowLeft size={14} />
                Back to workspace
              </button>
              <button
                type="button"
                onClick={handleDashboardLogout}
                className="inline-flex items-center gap-2 border border-[#D6D4CA] bg-white px-3 py-2 text-xs font-semibold text-[#656674] transition hover:border-[#A33B31] hover:bg-[#FCEDEA] hover:text-[#A33B31]"
                aria-label="Log out of co.lab"
                title="Log out"
              >
                <LogOut size={14} />
                Log out
              </button>
            </div>
          </header>

          <section className="py-8 sm:py-10">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[2px] text-[#3547D0]">
              Account / Personal details
            </p>
            <h1 className="text-3xl font-extrabold tracking-[-1.8px] sm:text-4xl">
              Your profile
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#777870]">
              View your account information and keep your display name up to date for your collaborators.
            </p>
          </section>

          <section className="border border-[#D6D4CA] bg-white shadow-[4px_4px_0_rgba(24,25,31,0.04)]">
            <div className="flex items-center gap-4 border-b border-[#E6E4DB] px-5 py-5 sm:px-7">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#E8EAFE] text-xl font-bold text-[#3547D0]">
                {initials}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-bold">{displayName}</h2>
                <p className="text-xs text-[#777870]">co.lab account</p>
              </div>
            </div>

            {profileLoading ? (
              <p className="px-5 py-8 text-sm text-[#777870] sm:px-7">Loading your personal details...</p>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-5 px-5 py-6 sm:px-7">
                <div>
                  <label htmlFor="profile-name" className="mb-2 block text-xs font-bold uppercase tracking-wide text-[#656674]">
                    Display name
                  </label>
                  <input
                    id="profile-name"
                    type="text"
                    value={profileName}
                    onChange={(event) => {
                      setProfileName(event.target.value);
                      setProfileError("");
                      setProfileSuccess("");
                    }}
                    minLength={2}
                    maxLength={100}
                    required
                    placeholder="Enter your name"
                    className="w-full max-w-xl border border-[#D6D4CA] bg-[#FCFCFA] px-3 py-3 text-sm text-[#18191F] outline-none transition focus:border-[#3547D0] focus:ring-2 focus:ring-[#3547D0]/10"
                  />
                  <p className="mt-1.5 text-xs text-[#93948D]">
                    This name appears in the Participants list and room chat.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="border border-[#E6E4DB] bg-[#FCFCFA] p-4">
                    <div className="mb-2 flex items-center gap-2 text-[#777870]">
                      <AtSign size={14} />
                      <span className="text-[10px] font-bold uppercase tracking-wide">Username</span>
                    </div>
                    <p className="break-all text-sm font-semibold text-[#262733]">
                      {profileData?.username || "Not available"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#93948D]">Username cannot be changed here.</p>
                  </div>
                  <div className="border border-[#E6E4DB] bg-[#FCFCFA] p-4">
                    <div className="mb-2 flex items-center gap-2 text-[#777870]">
                      <Mail size={14} />
                      <span className="text-[10px] font-bold uppercase tracking-wide">Email address</span>
                    </div>
                    <p className="break-all text-sm font-semibold text-[#262733]">
                      {profileData?.email || "Not available"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#93948D]">Email is read-only.</p>
                  </div>
                </div>

                {profileError && (
                  <p role="alert" className="border border-[#E8B9B2] bg-[#FCEDEA] px-3 py-2.5 text-sm text-[#A33B31]">
                    {profileError}
                  </p>
                )}
                {profileSuccess && (
                  <p role="status" className="border border-[#C9D8A5] bg-[#F2F6E8] px-3 py-2.5 text-sm text-[#58651F]">
                    {profileSuccess}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 border-t border-[#E6E4DB] pt-5">
                  <button
                    type="submit"
                    disabled={profileSaving || !profileData}
                    className="inline-flex items-center gap-2 border border-[#3547D0] bg-[#3547D0] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#2636AD] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Save size={14} />
                    {profileSaving ? "Saving..." : "Save changes"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileName(String(profileData?.name || ""));
                      setProfileError("");
                      setProfileSuccess("");
                    }}
                    disabled={profileSaving || !profileData}
                    className="border border-[#D6D4CA] bg-white px-4 py-2.5 text-xs font-semibold text-[#656674] transition hover:border-[#3547D0] hover:text-[#3547D0] disabled:opacity-50"
                  >
                    Reset
                  </button>
                </div>
              </form>
            )}
          </section>
        </div>
      </main>
    );
  }

  if (!roomId) {
    return (
      <main className="min-h-screen bg-[#F1EFE7] px-4 py-6 text-[#18191F] sm:px-6 sm:py-8">
        <div className="mx-auto max-w-5xl">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#D6D4CA] pb-4">
            <a href="/" className="inline-flex items-center gap-2 text-[#18191F] no-underline">
              <Code2 size={22} className="text-[#3547D0]" />
              <span className="text-xl font-extrabold tracking-[-1.5px]">co.lab</span>
              <span className="mb-[-7px] h-2 w-2 bg-[#3547D0]" />
            </a>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[11px] font-semibold uppercase tracking-[1.2px] text-[#777870]">
                Collaborative workspace
              </span>
              <button
                type="button"
                onClick={() => {
                  setDashboardView("profile");
                  setProfileError("");
                  setProfileSuccess("");
                }}
                className="inline-flex items-center gap-2 border border-[#D6D4CA] bg-white px-3 py-2 text-xs font-semibold text-[#656674] transition hover:border-[#3547D0] hover:text-[#3547D0] focus:outline-none focus:ring-2 focus:ring-[#3547D0]/30"
              >
                <UserRound size={14} />
                Profile
              </button>
              <button
                type="button"
                onClick={handleDashboardLogout}
                className="inline-flex items-center gap-2 border border-[#D6D4CA] bg-white px-3 py-2 text-xs font-semibold text-[#656674] transition hover:border-[#A33B31] hover:bg-[#FCEDEA] hover:text-[#A33B31] focus:outline-none focus:ring-2 focus:ring-[#3547D0]/30"
                aria-label="Log out of co.lab"
                title="Log out"
              >
                <LogOut size={14} />
                Log out
              </button>
            </div>
          </header>

          <section className="py-8 sm:py-10">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[2px] text-[#3547D0]">
              Your space / 001
            </p>
            <h1 className="text-3xl font-extrabold tracking-[-1.8px] sm:text-4xl">
              Workspace
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-6 text-[#777870]">
              Create a room or join an existing one using its ID. Your rooms and collaborations are collected here.
            </p>

            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <form
                onSubmit={handleCreateRoom}
                className="space-y-3 border border-[#D6D4CA] bg-white p-5 shadow-[4px_4px_0_rgba(24,25,31,0.04)]"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center bg-[#E8EAFE] text-[#3547D0]">
                    <Plus size={16} />
                  </span>
                  <h2 className="font-semibold tracking-tight">Create a room</h2>
                </div>
                <p className="text-xs leading-5 text-[#777870]">
                  Start a fresh collaborative coding session.
                </p>
                <input
                  type="text"
                  value={newRoomName}
                  onChange={(event) => {
                    setNewRoomName(event.target.value);
                    setActionError("");
                  }}
                  maxLength={48}
                  placeholder="Room name"
                  className="w-full rounded-none border border-[#D6D4CA] bg-[#FCFCFA] px-3 py-2.5 text-sm text-[#18191F] outline-none placeholder:text-[#A5A69F] focus:border-[#3547D0] focus:ring-2 focus:ring-[#3547D0]/10"
                />
                <button
                  type="submit"
                  disabled={creatingRoom}
                  className="inline-flex items-center gap-2 border border-[#3547D0] bg-[#3547D0] px-4 py-2.5 text-xs font-bold tracking-wide text-white transition hover:-translate-y-0.5 hover:bg-[#2636AD] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus size={15} />
                  {creatingRoom ? "Creating..." : "Create room"}
                </button>
              </form>

              <form
                onSubmit={handleJoinRoom}
                className="space-y-3 border border-[#D6D4CA] bg-white p-5 shadow-[4px_4px_0_rgba(24,25,31,0.04)]"
              >
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center bg-[#EEF2D8] text-[#58651F]">
                    <Users size={16} />
                  </span>
                  <h2 className="font-semibold tracking-tight">Join a room</h2>
                </div>
                <p className="text-xs leading-5 text-[#777870]">
                  Enter a room ID shared by a teammate.
                </p>
                <input
                  type="text"
                  value={joinRoomId}
                  onChange={(event) => {
                    setJoinRoomId(event.target.value);
                    setActionError("");
                  }}
                  placeholder="Enter room ID"
                  className="w-full rounded-none border border-[#D6D4CA] bg-[#FCFCFA] px-3 py-2.5 text-sm text-[#18191F] outline-none placeholder:text-[#A5A69F] focus:border-[#3547D0] focus:ring-2 focus:ring-[#3547D0]/10"
                />
                <button
                  type="submit"
                  disabled={joiningRoom}
                  className="border border-[#D6D4CA] bg-white px-4 py-2.5 text-xs font-bold tracking-wide text-[#18191F] transition hover:border-[#3547D0] hover:text-[#3547D0] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {joiningRoom ? "Joining..." : "Join room"}
                </button>
              </form>
            </div>

            {actionError && (
              <p className="mt-4 border border-[#E8B9B2] bg-[#FCEDEA] px-3 py-2.5 text-sm text-[#A33B31]">
                {actionError}
              </p>
            )}
          </section>

          <section className="border-t border-[#D6D4CA] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[1.5px] text-[#3547D0]">Owned by you</p>
                <h2 className="text-lg font-bold tracking-tight">Your Rooms</h2>
                <p className="mt-1 text-xs text-[#777870]">
                  Rooms you created. You are the owner and can delete the source room.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="border border-[#D6D4CA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#656674]">
                  {createdRooms.length} created
                </span>
                <span className="text-[11px] font-semibold text-[#66752A]">Live updates</span>
              </div>
            </div>

            {roomsLoading ? (
              <p className="mt-4 border border-[#D6D4CA] bg-white p-4 text-sm text-[#777870]">
                Loading your rooms...
              </p>
            ) : createdRooms.length === 0 ? (
              <p className="mt-4 border border-dashed border-[#C8C5B9] p-5 text-sm text-[#777870]">
                You haven't created any rooms yet. Create a room above to see it here.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#E6E4DB] border border-[#D6D4CA] bg-white">
                {createdRooms.map((room) => (
                  <div
                    key={room.room_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold">{room.name}</p>
                        <span className="bg-[#E8EAFE] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#3547D0]">
                          Owner
                        </span>
                      </div>
                      <p className="mt-1 truncate font-mono text-xs text-[#777870]">
                        {room.room_id}
                        <span className="ml-2 font-sans">
                          · {room.member_count ?? 1} members
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenRoom(room)}
                        className="border border-[#3547D0] bg-[#3547D0] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#2636AD]"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOwnedRoom(room)}
                        disabled={roomActionLoading === room.room_id}
                        title="Permanently delete this room for everyone"
                        className="border border-[#E8B9B2] px-3 py-1.5 text-xs font-semibold text-[#A33B31] transition hover:bg-[#FCEDEA] disabled:opacity-50"
                      >
                        {roomActionLoading === room.room_id ? "Deleting..." : "Delete room"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2 border border-[#D6D4CA] bg-[#E8EAFE]/70 px-3 py-2.5 text-xs leading-5 text-[#3547D0]">
              <strong>Delete room:</strong> permanently removes the source room. Other members will no longer be able to access it.
            </div>
          </section>

          <section className="mt-8 border-t border-[#D6D4CA] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="mb-1 text-[10px] font-bold uppercase tracking-[1.5px] text-[#66752A]">Shared with you</p>
                <h2 className="text-lg font-bold tracking-tight">Saved Rooms</h2>
                <p className="mt-1 text-xs text-[#777870]">
                  Rooms you joined using a room ID or invite.
                  {roomsLastUpdated && (
                    <span className="ml-2 text-[#66752A]">
                      Updated {roomsLastUpdated.toLocaleTimeString()}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="border border-[#D6D4CA] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#656674]">
                  {savedRooms.length} saved
                </span>
                <span className="text-[11px] font-semibold text-[#66752A]">Live updates</span>
              </div>
            </div>

            {roomsLoading ? (
              <p className="mt-4 border border-[#D6D4CA] bg-white p-4 text-sm text-[#777870]">
                Loading saved rooms...
              </p>
            ) : savedRooms.length === 0 ? (
              <p className="mt-4 border border-dashed border-[#C8C5B9] p-5 text-sm text-[#777870]">
                No saved rooms yet. Join someone else's room and it will appear here.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-[#E6E4DB] border border-[#D6D4CA] bg-white">
                {savedRooms.map((room) => (
                  <div
                    key={room.room_id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold">{room.name}</p>
                        <span className="bg-[#F1EFE7] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#656674]">
                          Joined
                        </span>
                      </div>
                      <p className="mt-1 truncate font-mono text-xs text-[#777870]">
                        {room.room_id}
                        <span className="ml-2 font-sans">
                          · {room.member_count ?? 1} members
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleOpenRoom(room)}
                        className="border border-[#3547D0] bg-[#3547D0] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#2636AD]"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveSavedRoom(room)}
                        disabled={roomActionLoading === room.room_id}
                        title="Remove only from your Saved Rooms list"
                        className="border border-[#D6D4CA] px-3 py-1.5 text-xs font-semibold text-[#656674] transition hover:border-[#3547D0] hover:text-[#3547D0] disabled:opacity-50"
                      >
                        {roomActionLoading === room.room_id ? "Removing..." : "Remove"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-2 border border-[#D6D4CA] bg-[#F7F6F0] px-3 py-2.5 text-xs leading-5 text-[#656674]">
              <strong>Remove from Saved Rooms:</strong> only removes the room from your list. It does not delete the source room or remove other members.
            </div>
          </section>
        </div>
      </main>
    );
  }

  if (isValidating) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1EFE7] text-sm text-[#656674]">
        Validating room...
      </div>
    );
  }

  if (!roomValid) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F1EFE7] px-4">
        <div className="w-full max-w-sm rounded-lg border border-[#D6D4CA] bg-white p-5">
          <h2 className="font-semibold">Room not found</h2>
          <p className="mt-2 text-sm text-[#656674]">
            {actionError || "This room does not exist or is no longer available."}
          </p>
          <button
            onClick={handleBackHome}
            className="mt-4 rounded-md bg-[#3547D0] px-4 py-2 text-sm font-medium text-white hover:bg-[#2636AD]"
          >
            Back to rooms
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <style>{`
        .yRemoteSelection {
          border-radius: 2px;
        }

        .yRemoteSelectionHead {
          position: absolute;
          box-sizing: border-box;
          height: 100%;
          pointer-events: none;
        }

        ${buildRemoteCursorStyles(participants)}
      `}</style>

      <main className="flex h-screen flex-col bg-[#F1EFE7] p-2 text-[#18191F] sm:p-3">
      <header className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-md border border-[#D6D4CA] bg-white px-3 py-2">
        <div className="flex items-center gap-3">
          <button
            onClick={handleBackHome}
            className="rounded-md p-2 text-[#656674] hover:bg-[#EAE8F0]"
            aria-label="Back to rooms"
          >
            <ArrowLeft size={17} />
          </button>
          <div className="flex items-center gap-2 font-semibold">
            <Code2 size={20} />
            co.lab
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-md bg-[#F1EFE7] px-3 py-2 font-mono">
            {roomId}
          </span>

          <div
            className="flex items-center gap-2 rounded-md px-2 py-1.5"
            title={participants.map((participant) => participant.name).join(", ")}
            aria-label={`${participants.length} participants online`}
          >
            <div className="flex items-center -space-x-2">
              {participants.slice(0, 4).map((participant) => (
                <span
                  key={participant.clientId}
                  title={participant.name}
                  className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[10px] font-semibold text-white"
                  style={{ backgroundColor: participant.color }}
                >
                  {participant.name.slice(0, 1).toUpperCase()}
                </span>
              ))}
              {participants.length > 4 && (
                <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-[#7770A6] text-[10px] font-semibold text-white">
                  +{participants.length - 4}
                </span>
              )}
            </div>
            <span className="flex items-center gap-1 text-xs text-[#656674]">
              <Users size={14} />
              {participants.length} online
            </span>
          </div>

          <span className="flex items-center gap-2 rounded-md px-2 py-2 text-[#656674]">
            <Circle
              size={8}
              fill={connectionStatus === "Connected" ? "#16A34A" : "#D97706"}
              color={connectionStatus === "Connected" ? "#16A34A" : "#D97706"}
            />
            {connectionStatus}
          </span>
          <button
            type="button"
            onClick={() => setChatOpen((open) => !open)}
            className={`flex items-center gap-1.5 rounded-md border px-3 py-2 ${
              chatOpen
                ? "border-[#3547D0] bg-[#3547D0] text-white"
                : "border-[#D6D4CA] text-[#4A4B58] hover:bg-[#F7F6F0]"
            }`}
            aria-pressed={chatOpen}
          >
            <MessageSquare size={14} />
            Chat
          </button>
          <button
            onClick={handleCopyLink}
            className="flex items-center gap-1 rounded-md border border-[#D6D4CA] px-3 py-2 hover:bg-[#F7F6F0]"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied" : "Copy ID"}
          </button>
        </div>
      </header>

      <section className="flex min-h-0 flex-1 overflow-hidden rounded-md border border-[#D6D4CA] bg-white">
        <aside className="hidden w-56 shrink-0 flex-col border-r border-[#D6D4CA] bg-[#F1EFE7] md:flex">
          <section className="flex min-h-0 flex-1 flex-col border-b border-[#D6D4CA]">
            <div className="flex shrink-0 items-center justify-between border-b border-[#D6D4CA] px-3 py-3">
              <span className="text-xs font-semibold text-[#656674]">PROJECT FILES</span>
              <button
                onClick={() => {
                  setShowFileInput(true);
                  setActionError("");
                }}
                className="rounded p-1 text-[#656674] hover:bg-[#E1E2EE]"
                title="Create file"
              >
                <PlusSquare size={16} />
              </button>
            </div>

            <div className="flex min-h-0 flex-1 flex-col p-2">
              {showFileInput && (
                <form
                  className="mb-2 shrink-0 space-y-2"
                  onSubmit={(event) => {
                    event.preventDefault();
                    handleCreateFile();
                  }}
                >
                  <input
                    autoFocus
                    type="text"
                    value={newFileName}
                    onChange={(event) => {
                      setNewFileName(event.target.value);
                      setActionError("");
                    }}
                    placeholder="File name, e.g. main.py"
                    className="w-full rounded-md border border-[#D6D4CA] bg-white px-2 py-2 text-xs outline-none focus:border-[#3547D0]"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="rounded-md bg-[#3547D0] px-3 py-1.5 text-xs font-medium text-white"
                    >
                      Create
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowFileInput(false);
                        setNewFileName("");
                        setActionError("");
                      }}
                      className="rounded-md border border-[#D6D4CA] px-3 py-1.5 text-xs"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              )}

              <div
                className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1"
                style={{ scrollbarWidth: "thin", scrollbarColor: "#A6A4B2 #F1EFE7" }}
              >
                {files.map((file) => (
                  <div
                    key={file.id}
                    onClick={() => {
                    setEditorFocused(false);
                    setActiveFileId(file.id);
                  }}
                    className={`group flex cursor-pointer items-center justify-between rounded-md px-2 py-2 text-sm ${
                      activeFileId === file.id
                        ? "bg-[#E7E8F3] text-[#18191F]"
                        : "text-[#656674] hover:bg-[#EAE8F0]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <FileCode2 size={15} className="shrink-0" />
                      <span className="truncate">{file.name}</span>
                    </div>
                    {files.length > 1 && (
                      <button
                        onClick={(event) => {
                          event.stopPropagation();
                          handleDeleteFile(file.id);
                        }}
                        className="hidden rounded p-1 text-[#777985] hover:bg-red-100 hover:text-red-700 group-hover:block"
                        title="Delete file"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                ))}
                {files.length === 0 && (
                  <p className="px-2 py-3 text-xs text-[#9395A0]">
                    No project files yet.
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="flex min-h-0 flex-1 flex-col">
            <div className="flex shrink-0 items-center justify-between border-b border-[#D6D4CA] px-3 py-3">
              <span className="text-xs font-semibold text-[#656674]">PARTICIPANTS</span>
              <span className="rounded-full bg-[#EEF2D8] px-2.5 py-1 text-[11px] font-semibold text-[#58672D]">
                {participants.length} online
              </span>
            </div>

            <div
              className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2 pr-1"
              style={{ scrollbarWidth: "thin", scrollbarColor: "#A6A4B2 #F1EFE7" }}
            >
              {participants.map((participant) => {
                const isCurrentUser =
                  participant.id === guestIdentityRef.current?.id;

                return (
                  <div
                    key={participant.clientId}
                    title={`${participant.name}: ${participant.activityLabel}`}
                    className="flex min-w-0 items-center gap-2 rounded-md px-2 py-2 hover:bg-[#EAE8F0]"
                  >
                    <span
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                      style={{ backgroundColor: participant.color }}
                    >
                      {participant.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-[#262733]">
                          {participant.name}
                        </span>
                        {isCurrentUser && (
                          <span className="shrink-0 rounded bg-[#E8EAFE] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#3547D0]">
                            You
                          </span>
                        )}
                      </span>
                      <span className="truncate text-xs text-[#777985]">
                        {participant.activityLabel}
                      </span>
                    </span>
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#EEF2D8]0"
                      title="Online"
                    />
                  </div>
                );
              })}

              {participants.length === 0 && (
                <p className="px-2 py-3 text-xs text-[#9395A0]">
                  Waiting for participants...
                </p>
              )}
            </div>
          </section>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between border-b border-[#D6D4CA] bg-white px-2">
            <div className="flex items-center gap-1 py-1">
              <button
                onClick={() => { setEditorFocused(false); setActiveWorkspace("editor"); }}
                className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium ${
                  activeWorkspace === "editor"
                    ? "bg-[#3547D0] text-white"
                    : "text-[#656674] hover:bg-[#EAE8F0]"
                }`}
              >
                <Code2 size={14} />
                Editor
              </button>
              <button
                onClick={() => { setEditorFocused(false); setActiveWorkspace("whiteboard"); }}
                className={`flex items-center gap-2 rounded-md px-3 py-2 text-xs font-medium ${
                  activeWorkspace === "whiteboard"
                    ? "bg-[#3547D0] text-white"
                    : "text-[#656674] hover:bg-[#EAE8F0]"
                }`}
              >
                <Shapes size={14} />
                Whiteboard
              </button>
            </div>

            <div className="flex min-w-0 items-center gap-2">
              <span className="hidden truncate px-2 text-xs text-[#777985] sm:block">
                {activeWorkspace === "editor"
                  ? `${activeFile?.name || "Main.java"} · ${getLanguageLabel(activeFile?.language)}`
                  : "Shared canvas"}
              </span>
              {activeWorkspace === "editor" && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setEditorTheme((currentTheme) =>
                        currentTheme === "vs-dark" ? "vs" : "vs-dark"
                      )
                    }
                    title={`Switch to ${editorTheme === "vs-dark" ? "light" : "dark"} editor theme`}
                    aria-label={`Switch to ${editorTheme === "vs-dark" ? "light" : "dark"} editor theme`}
                    className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-medium ${
                      editorTheme === "vs-dark"
                        ? "border-[#3547D0] bg-[#E8EAFE] text-[#3547D0]"
                        : "border-[#D6D4CA] text-[#656674] hover:bg-[#F7F6F0]"
                    }`}
                  >
                    {editorTheme === "vs-dark" ? <Sun size={14} /> : <Moon size={14} />}
                    {editorTheme === "vs-dark" ? "Light" : "Dark"}
                  </button>

                  <button
                    onClick={() => {
                      if (terminalOpen) {
                        handleTerminalClose();
                      } else {
                        setTerminalOpen(true);
                      }
                    }}
                    className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-xs font-medium ${
                      terminalOpen
                        ? "border-[#A6A9BA] bg-[#F1EFE7] text-[#18191F]"
                        : "border-[#D6D4CA] text-[#656674] hover:bg-[#F7F6F0]"
                    }`}
                  >
                    <TerminalSquare size={14} />
                    Terminal
                  </button>
                  <button
                    onClick={handleRunCode}
                    disabled={isRunning || !editorReady || !activeFile}
                    className="flex items-center gap-1.5 rounded-md bg-[#3547D0] px-3 py-2 text-xs font-semibold text-white hover:bg-[#2636AD] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isRunning ? (
                      <LoaderCircle size={14} className="animate-spin" />
                    ) : (
                      <Play size={14} />
                    )}
                    {isRunning ? "Running" : "Run"}
                  </button>
                </>
              )}
            </div>
          </div>

          <div
            className={`min-h-0 flex-1 flex-col ${
              activeWorkspace === "editor" ? "flex" : "hidden"
            }`}
          >
            <div className="min-h-0 flex-1">
              <Editor
                height="100%"
                defaultLanguage="java"
                defaultValue=""
                theme={editorTheme}
                onMount={handleEditorMount}
                options={{
                  minimap: { enabled: false },
                  fontSize: 14,
                  fontFamily: "Consolas, monospace",
                  automaticLayout: true,
                  scrollBeyondLastLine: false,
                  wordWrap: "on",
                  padding: { top: 12 },
                  readOnly: false,
                  cursorBlinking: "smooth",
                  smoothScrolling: true,
                }}
              />
            </div>
            <div
              className={`flex shrink-0 justify-between border-t px-3 py-1.5 text-xs ${
                editorTheme === "vs-dark"
                  ? "border-[#414252] bg-[#252633] text-[#9395A0]"
                  : "border-[#D6D4CA] bg-[#F1EFE7] text-[#777870]"
              }`}
            >
              <span>{getLanguageLabel(activeFile?.language)}</span>
              <span>UTF-8 · LF</span>
            </div>

            {terminalOpen && (
              <section className="flex h-64 shrink-0 flex-col border-t border-[#D6D4CA] bg-[#18191F]">
                <div className="flex shrink-0 items-center justify-between border-b border-[#414252] bg-[#252633] px-3 py-2">
                  <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#B7BAC7]">
                    <TerminalSquare size={14} />
                    TERMINAL
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                        executionStatus === "running"
                          ? "bg-emerald-950 text-[#D9F36A]"
                          : executionStatus === "error"
                            ? "bg-red-950 text-red-400"
                            : "bg-slate-800 text-[#9395A0]"
                      }`}
                    >
                      {executionStatus === "running"
                        ? "RUNNING"
                        : executionStatus.toUpperCase()}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setTerminalOutput("")}
                      className="text-xs text-[#9395A0] hover:text-white"
                    >
                      Clear
                    </button>
                    {isRunning && (
                      <button
                        type="button"
                        onClick={() => {
                          appendTerminalOutput("^C\n");
                          stopExecution();
                        }}
                        className="text-xs text-red-400 hover:text-red-300"
                      >
                        Stop
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleTerminalClose}
                      className="rounded p-1 text-[#9395A0] hover:bg-[#414252] hover:text-white"
                      aria-label="Close terminal"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                <div
                  ref={terminalOutputRef}
                  onClick={() => {
                    if (isRunning && executionStatus === "running") {
                      terminalInputRef.current?.focus();
                    }
                  }}
                  className={`min-h-0 flex-1 overflow-y-auto px-3 py-2 font-mono text-[13px] leading-5 text-[#E9E9EF] ${
                    isRunning && executionStatus === "running" ? "cursor-text" : ""
                  }`}
                  style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}
                  aria-label="Program terminal. Click to type program input."
                >
                  {terminalOutput ? (
                    <span>{terminalOutput}</span>
                  ) : (
                    <span className="text-[#777985]">
                      Press Run to start the program. Program output and errors will appear here.
                    </span>
                  )}

                  {isRunning && executionStatus === "running" && (
                    <input
                      ref={terminalInputRef}
                      type="text"
                      value={terminalInput}
                      onChange={(event) => setTerminalInput(event.target.value)}
                      onKeyDown={handleTerminalInputKeyDown}
                      autoComplete="off"
                      autoCapitalize="off"
                      spellCheck={false}
                      aria-label="Program input"
                      title="Type program input and press Enter"
                      className="inline-block align-baseline border-0 bg-transparent p-0 font-mono text-[13px] leading-5 text-[#E9E9EF] caret-[#D9F36A] outline-none"
                      style={{
                        width: `${Math.max(1, terminalInput.length + 1)}ch`,
                        maxWidth: "100%",
                      }}
                    />
                  )}
                </div>
              </section>
            )}
          </div>

          {activeWorkspace === "whiteboard" && (
            <div className="min-h-0 flex-1 bg-white">
              {yjsReady && ydocRef.current ? (
                <SyncedWhiteboard key={roomId} ydoc={ydocRef.current} />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-[#777985]">
                  Connecting whiteboard...
                </div>
              )}
            </div>
          )}
        </div>

        {chatOpen && (
          <aside className="flex w-full max-w-sm shrink-0 flex-col border-l border-[#D6D4CA] bg-white sm:w-80">
            <div className="flex shrink-0 items-center justify-between border-b border-[#D6D4CA] px-3 py-3">
              <div className="flex items-center gap-2">
                <MessageSquare size={16} className="text-[#4A4B58]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#262733]">
                    Room Chat
                  </h2>
                  <p className="text-[11px] text-[#777985]">
                    Messages are visible to room members
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span
                  className={`h-2 w-2 rounded-full ${
                    chatStatus === "connected"
                      ? "bg-[#EEF2D8]0"
                      : chatStatus === "connecting"
                        ? "bg-amber-500"
                        : "bg-red-500"
                  }`}
                  title={chatStatus}
                />
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  className="rounded p-1 text-[#777985] hover:bg-[#EAE8F0]"
                  aria-label="Close room chat"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto bg-[#F1EFE7] px-3 py-3">
              {chatStatus === "connecting" && (
                <p className="mb-3 text-center text-xs text-[#777985]">
                  Connecting to room chat...
                </p>
              )}

              {chatError && (
                <div className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  <p>{chatError}</p>
                  <button
                    type="button"
                    onClick={reconnectChat}
                    className="mt-2 font-semibold underline"
                  >
                    Retry connection
                  </button>
                </div>
              )}

              {chatMessages.length === 0 && chatStatus === "connected" && (
                <div className="flex h-full min-h-40 flex-col items-center justify-center text-center">
                  <MessageSquare size={26} className="text-[#B7BAC7]" />
                  <p className="mt-2 text-sm font-medium text-[#656674]">
                    No messages yet
                  </p>
                  <p className="mt-1 max-w-52 text-xs text-[#9395A0]">
                    Start a conversation with everyone in this room.
                  </p>
                </div>
              )}

              <div className="space-y-4">
                {chatMessages.map((message) => {
                  const isOwnMessage = Number(message.sender_id) === Number(chatUserId);
                  const senderName = isOwnMessage
                    ? "You"
                    : String(message.sender_name || "Guest").trim() || "Guest";

                  return (
                    <div
                      key={message.id}
                      className={`flex w-full ${isOwnMessage ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`flex max-w-[88%] items-end gap-2 ${
                          isOwnMessage ? "flex-row-reverse" : "flex-row"
                        }`}
                      >
                        {!isOwnMessage && (
                          <span
                            className="mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                            style={{
                              backgroundColor: message.sender_color || "#64748B",
                            }}
                            title={message.sender_name || "Guest"}
                          >
                            {(message.sender_name || "G").slice(0, 1).toUpperCase()}
                          </span>
                        )}

                        <div
                          className={`min-w-0 rounded-2xl px-3 py-2 shadow-sm ${
                            isOwnMessage
                              ? "rounded-br-sm bg-[#E7E9FF] text-[#252B61]"
                              : "rounded-bl-sm border border-[#D6D4CA] bg-white text-[#262733]"
                          }`}
                        >
                          <p
                            className={`mb-1 text-[11px] font-semibold ${
                              isOwnMessage ? "text-right" : "text-left"
                            }`}
                            style={{ color: message.sender_color || "#475569" }}
                          >
                            {senderName}
                          </p>

                          <p className="whitespace-pre-wrap break-words text-sm leading-5">
                            {message.content}
                          </p>

                          <div
                            className={`mt-1 text-right text-[10px] ${
                              isOwnMessage ? "text-[#777985]" : "text-[#9395A0]"
                            }`}
                          >
                            {message.created_at
                              ? new Date(message.created_at).toLocaleTimeString(
                                  [],
                                  { hour: "2-digit", minute: "2-digit" }
                                )
                              : ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatMessagesEndRef} />
              </div>
            </div>

            <form
              onSubmit={handleSendChatMessage}
              className="shrink-0 border-t border-[#D6D4CA] bg-white p-3"
            >
              <div className="rounded-lg border border-[#D6D4CA] bg-white p-2 focus-within:border-[#3547D0] focus-within:ring-1 focus-within:ring-[#AEB6F3]">
                <textarea
                  ref={chatInputRef}
                  rows={2}
                  value={chatDraft}
                  onChange={(event) => setChatDraft(event.target.value)}
                  onKeyDown={handleChatInputKeyDown}
                  disabled={chatStatus !== "connected"}
                  maxLength={2000}
                  placeholder={
                    chatStatus === "connected"
                      ? "Message everyone in this room..."
                      : "Connect to chat to send a message..."
                  }
                  className="w-full resize-none bg-transparent text-sm text-[#262733] outline-none placeholder:text-[#9395A0] disabled:cursor-not-allowed"
                />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[10px] text-[#9395A0]">
                    Enter to send · Shift + Enter for a new line
                  </span>
                  <button
                    type="submit"
                    disabled={
                      chatStatus !== "connected" || !chatDraft.trim()
                    }
                    className="flex items-center gap-1.5 rounded-md bg-[#3547D0] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#2636AD] disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Send size={12} />
                    Send
                  </button>
                </div>
              </div>
            </form>
          </aside>
        )}
      </section>

      {actionError && (
        <p className="mt-2 shrink-0 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {actionError}
        </p>
      )}
      </main>
    </>
  );

}

export default App;
