
from urllib.parse import parse_qs

from fastapi import HTTPException

from app.websockets.server import websocket_asgi_app
from app.rooms import controller
from app.utils.db import LocalSession
from app.utils.helpers import get_user_and_token_data


async def reject_connection(send, reason):
    await send({
        "type": "websocket.close",
        "code": 1008,
        "reason": reason
    })


async def room_validation_app(scope, receive, send):
    """Authenticate and authorize Yjs WebSocket connections."""

    if scope["type"] != "websocket":
        await send({
            "type": "http.response.start",
            "status": 404,
            "headers": [
                (b"content-type", b"text/plain; charset=utf-8")
            ],
        })
        await send({
            "type": "http.response.body",
            "body": b"Not Found"
        })
        return

    # Extract room ID from the WebSocket path.
    parts = [
        part
        for part in scope.get("path", "").split("/")
        if part
    ]

    if len(parts) == 2 and parts[0] == "ws":
        room_id = parts[1]

    elif (
        len(parts) == 1
        and scope.get("root_path", "").rstrip("/").endswith("/ws")
    ):
        room_id = parts[0]

    else:
        await reject_connection(
            send,
            "Unsupported Yjs path. Expected /ws/{room_id}."
        )
        return

    # Extract the short-lived ticket from the query string.
    try:
        query_string = scope.get("query_string", b"").decode("utf-8")
        query_params = parse_qs(query_string, strict_parsing=True)
        tickets = query_params.get("ticket", [])

        if len(tickets) != 1 or not tickets[0]:
            await reject_connection(
                send,
                "Yjs authentication ticket is missing."
            )
            return

        ticket = tickets[0]

    except (UnicodeDecodeError, ValueError):
        await reject_connection(
            send,
            "Invalid WebSocket authentication parameters."
        )
        return

    db = LocalSession()

    try:
        # Verify JWT signature, expiry, and active user.
        try:
            current_user, token_data = get_user_and_token_data(
                ticket,
                db
            )
        except HTTPException:
            await reject_connection(
                send,
                "Invalid or expired Yjs authentication ticket."
            )
            return

        # Ensure this ticket is specifically intended for Yjs.
        if token_data.get("purpose") != "yjs":
            await reject_connection(
                send,
                "Invalid authentication ticket purpose."
            )
            return

        # Prevent using a ticket issued for another room.
        if token_data.get("room_id") != room_id:
            await reject_connection(
                send,
                "This ticket is not valid for this room."
            )
            return

        # Verify the room exists.
        if not controller.room_exists(room_id):
            await reject_connection(
                send,
                "Room does not exist."
            )
            return

        # Verify the authenticated user is still a room member.
        if not controller.is_room_member(
            room_id,
            current_user.id
        ):
            await reject_connection(
                send,
                "You are not a member of this room."
            )
            return

    finally:
        db.close()

    # Only authenticated and authorized connections reach pycrdt.
    await websocket_asgi_app(scope, receive, send)
