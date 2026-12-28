from __future__ import annotations

import os
import site
import sys
import sysconfig
from pathlib import Path


def _resolve_user_site_dir(user_base: Path) -> Path:
    scheme_getter = getattr(sysconfig, "get_preferred_scheme", None)
    if callable(scheme_getter):
        try:
            scheme = scheme_getter("user")
            purelib = sysconfig.get_path("purelib", scheme=scheme, vars={"userbase": str(user_base)})
            if purelib:
                return Path(purelib)
        except (KeyError, ValueError):
            pass
    if os.name == "nt":
        return user_base / f"Python{sys.version_info.major}{sys.version_info.minor}" / "site-packages"
    return user_base / "lib" / f"python{sys.version_info.major}.{sys.version_info.minor}" / "site-packages"


def _bootstrap_local_user_site() -> None:
    root = Path(__file__).resolve().parent
    user_base = root / ".python-user-base"
    user_site = _resolve_user_site_dir(user_base)
    user_site.mkdir(parents=True, exist_ok=True)

    site.USER_BASE = str(user_base)
    site.USER_SITE = str(user_site)
    os.environ["PYTHONUSERBASE"] = str(user_base)

    if str(user_site) not in sys.path:
        sys.path.append(str(user_site))


_bootstrap_local_user_site()

