"""In-memory scan progress store for SSE log streaming.

Thread-safe via a lock so the background scan can push lines while
the SSE endpoint reads them concurrently.
"""
from __future__ import annotations

import threading


class ScanProgressStore:
    def __init__(self):
        self._lock = threading.Lock()
        self._streams: dict[str, list[str]] = {}
        self._done: dict[str, bool] = {}

    def create(self, scan_id: str) -> None:
        with self._lock:
            self._streams[scan_id] = []
            self._done[scan_id] = False

    def push(self, scan_id: str, line: str) -> None:
        with self._lock:
            if scan_id in self._streams:
                self._streams[scan_id].append(line)

    def read_new(self, scan_id: str, cursor: int) -> tuple[list[str], int, bool]:
        """Return (new_lines, new_cursor, is_done) since the given cursor."""
        with self._lock:
            lines = self._streams.get(scan_id, [])
            new = lines[cursor:]
            done = self._done.get(scan_id, True)
            return new, len(lines), done

    def finish(self, scan_id: str) -> None:
        with self._lock:
            self._done[scan_id] = True

    def cleanup(self, scan_id: str) -> None:
        with self._lock:
            self._streams.pop(scan_id, None)
            self._done.pop(scan_id, None)


# Module-level singleton
_store: ScanProgressStore | None = None
_lock = threading.Lock()


def get_progress_store() -> ScanProgressStore:
    global _store
    if _store is None:
        with _lock:
            if _store is None:
                _store = ScanProgressStore()
    return _store