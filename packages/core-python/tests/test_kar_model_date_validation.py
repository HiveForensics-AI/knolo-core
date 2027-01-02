from knolo.kar_model import _is_date

def test_kar_model_date_rejects_unicode_digits_and_impossible_calendar_dates():
    assert _is_date("2026-06-15") is True
    assert _is_date("2024-02-29") is True
    assert _is_date("2026-02-29") is False
    assert _is_date("2026-02-30") is False
    assert _is_date("2026-13-01") is False
    assert _is_date("2026-00-10") is False
    assert _is_date("2026-04-31") is False
    assert _is_date("٢٠٢٦-01-01") is False
    assert _is_date("2026-²1-01") is False
