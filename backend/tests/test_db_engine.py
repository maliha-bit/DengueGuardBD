from app.db import engine


def test_engine_pool_is_small_and_pre_pings():
    assert engine.pool.size() == 5
    assert engine.pool._max_overflow == 5
    assert engine.pool._recycle == 300
    assert engine.pool._pre_ping is True
