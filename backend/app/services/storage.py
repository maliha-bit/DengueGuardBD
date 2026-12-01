import asyncio
from pathlib import Path
from typing import Protocol

from app.config import settings


class Storage(Protocol):
    async def save(self, key: str, data: bytes) -> None: ...
    async def read(self, key: str) -> bytes: ...
    async def delete(self, key: str) -> None: ...


class LocalStorage:
    """Writes uploaded file bytes to local disk, never to the database. Swapping to cloud
    storage later means writing one new class implementing the same three methods."""

    def __init__(self, root: Path) -> None:
        self._root = Path(root)

    def _path(self, key: str) -> Path:
        return self._root / key

    async def save(self, key: str, data: bytes) -> None:
        def _write() -> None:
            path = self._path(key)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)

        await asyncio.to_thread(_write)

    async def read(self, key: str) -> bytes:
        path = self._path(key)
        if not path.is_file():
            raise FileNotFoundError(key)
        return await asyncio.to_thread(path.read_bytes)

    async def delete(self, key: str) -> None:
        path = self._path(key)
        if not path.is_file():
            raise FileNotFoundError(key)
        await asyncio.to_thread(path.unlink)


def get_storage() -> Storage:
    return LocalStorage(Path(settings.upload_dir))
