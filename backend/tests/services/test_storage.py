import pytest

from app.services.storage import LocalStorage


@pytest.mark.asyncio
async def test_local_storage_round_trip(tmp_path):
    storage = LocalStorage(tmp_path)
    await storage.save("u1/r1.png", b"hello")
    assert await storage.read("u1/r1.png") == b"hello"
    await storage.delete("u1/r1.png")
    with pytest.raises(FileNotFoundError):
        await storage.read("u1/r1.png")


@pytest.mark.asyncio
async def test_local_storage_read_missing_key_raises(tmp_path):
    storage = LocalStorage(tmp_path)
    with pytest.raises(FileNotFoundError):
        await storage.read("does/not/exist.png")
