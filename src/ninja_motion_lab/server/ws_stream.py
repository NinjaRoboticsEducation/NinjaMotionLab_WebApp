"""WebSocket broadcaster streaming compact SimStatusSnapshot frames at ~30 Hz."""

from __future__ import annotations

import asyncio
from contextlib import suppress
from typing import Any

from fastapi import WebSocket

WS_SEND_TIMEOUT_S = 0.25


class PoseBroadcaster:
    """Manages connected /ws/sim WebSocket clients and broadcasts JSON snapshots."""

    def __init__(self, *, send_timeout_s: float = WS_SEND_TIMEOUT_S) -> None:
        self._clients: set[WebSocket] = set()
        self._send_timeout_s = send_timeout_s

    @property
    def client_count(self) -> int:
        return len(self._clients)

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._clients.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self._clients.discard(websocket)

    async def _send_one(self, ws: WebSocket, payload: dict[str, Any]) -> WebSocket | None:
        try:
            await asyncio.wait_for(ws.send_json(payload), timeout=self._send_timeout_s)
            return None
        except Exception:
            return ws

    async def broadcast(self, payload: dict[str, Any]) -> None:
        if not self._clients:
            return
        clients = list(self._clients)
        results = await asyncio.gather(
            *(self._send_one(ws, payload) for ws in clients),
            return_exceptions=True,
        )
        for ws, outcome in zip(clients, results, strict=True):
            if outcome is not None:
                self._clients.discard(ws)
                with suppress(Exception):
                    await asyncio.wait_for(ws.close(code=1001), timeout=0.1)
