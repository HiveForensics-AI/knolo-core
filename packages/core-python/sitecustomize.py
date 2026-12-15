from __future__ import annotations

import os
import site
import sys
from pathlib import Path


def _user_site_dir(
    user_base: Path,
    *,
    is_windows: bool | None = None,
    version_info: tuple[int, int] | None = None,
) -> Path:
    win = (os.name == "nt") if is_windows is None else is_windows
    major, minor = (
        (sys.version_info.major, sys.version_info.minor)
        if version_info is None
        else version_info
    )
    if win:
        return user_base / f"Python{major}{minor}" / "site-packages"
    return user_base / "lib" / f"python{major}.{minor}" / "site-packages"


def _bootstrap_local_user_site() -> None:
    if not site.ENABLE_USER_SITE:
        return
    root = Path(__file__).resolve().parent
    user_base = root / ".python-user-base"
    user_site = _user_site_dir(user_base)
    try:
        user_site.mkdir(parents=True, exist_ok=True)
    except OSError:
        return

    site.USER_BASE = str(user_base)
    site.USER_SITE = str(user_site)
    os.environ["PYTHONUSERBASE"] = str(user_base)

    if str(user_site) not in sys.path:
        sys.path.append(str(user_site))


_bootstrap_local_user_site()
