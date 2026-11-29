
const API_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000";


// Handle API responses.
async function handleResponse(response) {
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.detail || "Something went wrong.");
  }

  return data;
}


// Register a new user.
export async function registerUser(userData) {
  const response = await fetch(`${API_URL}/user/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(userData)
  });

  return handleResponse(response);
}


// Login an existing user.
export async function loginUser(credentials) {
  const response = await fetch(`${API_URL}/user/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(credentials)
  });

  return handleResponse(response);
}


// Verify the JWT token.
export async function verifyToken(token) {
  const response = await fetch(`${API_URL}/user/is_auth`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`
    }
  });

  return handleResponse(response);
}
