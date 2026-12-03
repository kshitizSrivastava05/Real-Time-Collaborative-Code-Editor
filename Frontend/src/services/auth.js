
const API_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";

// Convert FastAPI errors into readable messages.
function formatErrorDetail(detail) {
  if (typeof detail === "string") {
    return detail;
  }

  if (Array.isArray(detail)) {
    const messages = detail.map((error) => {
      if (typeof error === "string") {
        return error;
      }

      const message = error?.msg || error?.message;
      const location = Array.isArray(error?.loc)
        ? error.loc.filter((part) => part !== "body").join(".")
        : "";

      if (message && location) {
        return `${location}: ${message}`;
      }

      return message || null;
    }).filter(Boolean);

    return messages.length
      ? messages.join("\n")
      : "Request validation failed.";
  }

  if (detail && typeof detail === "object") {
    return detail.message || JSON.stringify(detail);
  }

  return "Something went wrong.";
}

async function handleResponse(response) {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = formatErrorDetail(
      data.detail || data.message
    );

    throw new Error(message);
  }

  return data;
}

export async function registerUser(userData) {
  const response = await fetch(`${API_URL}/user/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(userData),
  });

  return handleResponse(response);
}

export async function loginUser(credentials) {
  const response = await fetch(`${API_URL}/user/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(credentials),
  });

  return handleResponse(response);
}

export async function verifyToken(token) {
  const response = await fetch(`${API_URL}/user/is_auth`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  return handleResponse(response);
}
