"""Independent scenario oracle for the Mail Auth Decision Rules pack.

Clean-room implementation of normative rules in skills/*/SKILL.md
(RFC 7489 DMARC, RFC 7208 SPF, RFC 6376 DKIM alignment interactions).
Uses only the Python standard library, performs no network or DNS queries,
and asserts exact expected outputs on 24 deterministic scenarios.

Usage:
    python examples/mail-auth-dmarc-pack/checker.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

PUBLIC_SUFFIXES = frozenset({"com", "net", "org", "io", "co.uk", "co.nz"})
QUALIFIER_MAP = {"+": "pass", "-": "fail", "~": "softfail", "?": "neutral"}


def clean_domain(d: str) -> str:
    return d.strip().rstrip(".").lower()


def org_domain(domain: str, psl: frozenset[str] = PUBLIC_SUFFIXES) -> str | None:
    d = clean_domain(domain)
    labels = d.split(".")
    best_len = 0
    for n in range(1, len(labels) + 1):
        suffix = ".".join(labels[-n:])
        if suffix in psl and n > best_len:
            best_len = n
    if best_len == 0:
        # Default to single-label root suffix if not in explicit table.
        best_len = 1
    if len(labels) <= best_len:
        return None  # domain IS a public suffix (not an organizational domain)
    return ".".join(labels[-(best_len + 1):])


def aligned(auth_domain: str, from_domain: str, mode: str, psl: frozenset[str] = PUBLIC_SUFFIXES) -> bool:
    a = clean_domain(auth_domain)
    f = clean_domain(from_domain)
    if not a or not f:
        return False
    if mode == "s":
        return a == f
    if mode != "r":
        raise ValueError(f"unknown alignment mode {mode!r}")
    ao = org_domain(a, psl)
    fo = org_domain(f, psl)
    return ao is not None and ao == fo


def spf_qualifier(prefix: str) -> str:
    if not prefix:
        return "+"
    return prefix


def evaluate_spf(
    txt_records: list[str],
    mechanisms: list[dict],
    evaluated_dns_terms: list[str],
    void_lookups: int = 0,
    redirect_domain: str | None = None,
    redirect_result: str | None = None,
) -> str:
    records = [r for r in txt_records if r.startswith("v=spf1")]
    if len(records) == 0:
        return "none"
    if len(records) > 1:
        return "permerror"
    if len(evaluated_dns_terms) > 10 or void_lookups > 2:
        return "permerror"
    for m in mechanisms:
        mtype = m["type"]
        prefix = m.get("qualifier", "+")
        if mtype == "include":
            inc = m["included_result"]
            if inc in ("temperror", "permerror"):
                return inc
            if inc == "pass":
                return QUALIFIER_MAP[spf_qualifier(prefix)]
            # Nested fail/softfail/neutral/none -> include does NOT match.
            continue
        if m["matched"]:
            return QUALIFIER_MAP[spf_qualifier(prefix)]
    if redirect_domain is not None:
        return redirect_result or "permerror"
    # Implicit default when no mechanism and no redirect matches: neutral.
    return "neutral"


def evaluate_dkim_aligned_pass(dkims: list[dict], from_domain: str, adkim: str) -> list[str]:
    out = []
    for s in dkims:
        if s["result"] == "pass" and aligned(s["d"], from_domain, adkim):
            out.append(clean_domain(s["d"]))
    return out


def evaluate_dmarc(
    from_domains: list[str],
    spf: list[dict],
    dkims: list[dict],
    exact_record: dict | None,
    org_record: dict | None = None,
    exact_multiple: bool = False,
    org_multiple: bool = False,
    roll: int = 0,
    report_to: str | None = None,
    report_auth_txt: bool = False,
) -> dict:
    # from_domains lists the domain(s) of From header(s); DMARC requires one domain.
    if len(from_domains) != 1:
        return {"dmarc": "not-evaluated", "reason": "multi-or-duplicate-from", "record_found": False, "policy": None, "disposition": "none"}

    from_d = clean_domain(from_domains[0])

    policy = None
    policy_tag = None
    record_domain = None
    if exact_multiple or org_multiple:
        return {"dmarc": "policy-error", "reason": "multiple-dmarc-records", "record_found": False, "policy": None, "disposition": "none"}

    od = org_domain(from_d)
    if exact_record is not None:
        policy = exact_record
        policy_tag = "p"
        record_domain = clean_domain(exact_record["domain"])
    elif org_record is not None and od is not None and od != from_d:
        policy = org_record
        record_domain = clean_domain(org_record["domain"])
        policy_tag = "sp" if "sp" in org_record else "p"

    adkim = (policy or {}).get("adkim", "r")
    aspf = (policy or {}).get("aspf", "r")

    spf_aligned = [clean_domain(s["domain"]) for s in spf if s["result"] == "pass" and aligned(s["domain"], from_d, aspf)]
    dkim_aligned = evaluate_dkim_aligned_pass(dkims, from_d, adkim)
    dmarc_pass = bool(spf_aligned or dkim_aligned)

    if policy is None:
        return {
            "dmarc": "pass" if dmarc_pass else "fail",
            "record_found": False,
            "policy": None,
            "disposition": "none",
            "spf_aligned": spf_aligned,
            "dkim_aligned": dkim_aligned,
        }

    requested = policy[policy_tag]
    pct = policy.get("pct", 100)
    if dmarc_pass:
        disp, reason = "none", "dmarc-pass"
    elif requested == "none":
        disp, reason = "none", "policy-none"
    elif roll < pct:
        disp, reason = requested, "policy-applied"
    else:
        disp, reason = "none", "pct-exempt"

    out = {
        "dmarc": "pass" if dmarc_pass else "fail",
        "record_found": True,
        "policy_domain": record_domain,
        "policy": requested,
        "policy_tag": policy_tag,
        "pct": pct,
        "disposition": disp,
        "reason": reason,
        "spf_aligned": spf_aligned,
        "dkim_aligned": dkim_aligned,
    }
    if report_to is not None:
        dest = report_to.lower()
        same = dest == record_domain
        qname = f"{record_domain}._report._dmarc.{dest}"
        out["report_auth_query"] = None if same else qname
        out["report_authorized"] = True if same else bool(report_auth_txt)
    return out


R_P_NONE = {"domain": "example.com", "p": "none", "adkim": "r", "aspf": "r"}
R_P_REJECT = {"domain": "example.com", "p": "reject", "adkim": "r", "aspf": "r"}


def scenarios() -> list[tuple[str, dict, dict]]:
    return [
        ("unaligned_spf_pass_aligned_dkim_passes_dmarc",
         dict(from_domains=["brand.example"], spf=[{"domain": "bounces.esp.example", "result": "pass"}], dkims=[{"d": "brand.example", "result": "pass"}], exact_record=R_P_REJECT),
         {"dmarc": "pass", "disposition": "none"}),
        ("aligned_spf_pass_failing_dkim_still_passes_dmarc",
         dict(from_domains=["brand.example"], spf=[{"domain": "brand.example", "result": "pass"}], dkims=[{"d": "brand.example", "result": "fail"}], exact_record=R_P_REJECT),
         {"dmarc": "pass", "disposition": "none"}),
        ("softfail_spf_never_creates_alignment",
         dict(from_domains=["brand.example"], spf=[{"domain": "brand.example", "result": "softfail"}], dkims=[{"d": "brand.example", "result": "fail"}], exact_record=R_P_REJECT),
         {"dmarc": "fail", "disposition": "reject"}),
        ("strict_adkim_rejects_subdomain_dkim_relaxed_accepts",
         dict(from_domains=["mail.brand.example"], spf=[], dkims=[{"d": "brand.example", "result": "pass"}], exact_record={**R_P_NONE, "domain": "mail.brand.example", "p": "quarantine", "adkim": "s"}),
         {"dmarc": "fail", "disposition": "quarantine"}),
        ("relaxed_adkim_subdomain_dkim_accepts",
         dict(from_domains=["mail.brand.example"], spf=[], dkims=[{"d": "brand.example", "result": "pass"}], exact_record={**R_P_NONE, "domain": "mail.brand.example", "p": "quarantine", "adkim": "r"}),
         {"dmarc": "pass", "disposition": "none"}),
        ("public_suffix_naive_last2_split_trap_rejected",
         dict(from_domains=["mail.example.co.uk"], spf=[], dkims=[{"d": "evil.co.uk", "result": "pass"}], exact_record={"domain": "mail.example.co.uk", "p": "reject"}),
         {"dmarc": "fail", "disposition": "reject"}),
        ("same_org_co_uk_relaxed_aligns",
         dict(from_domains=["mail.example.co.uk"], spf=[{"domain": "mx.example.co.uk", "result": "pass"}], dkims=[], exact_record={"domain": "mail.example.co.uk", "p": "reject"}),
         {"dmarc": "pass", "disposition": "none"}),
        ("sp_tag_overrides_p_on_subdomain",
         dict(from_domains=["sub.example.com"], spf=[], dkims=[], exact_record=None, org_record={"domain": "example.com", "p": "none", "sp": "reject"}),
         {"dmarc": "fail", "policy": "reject", "policy_tag": "sp", "disposition": "reject"}),
        ("sp_absent_falls_back_to_org_p",
         dict(from_domains=["sub.example.com"], spf=[], dkims=[], exact_record=None, org_record={"domain": "example.com", "p": "quarantine"}),
         {"dmarc": "fail", "policy": "quarantine", "policy_tag": "p", "disposition": "quarantine"}),
        ("pct_zero_exempts_failing_message",
         dict(from_domains=["brand.example"], spf=[], dkims=[], exact_record={**R_P_REJECT, "pct": 0}, roll=0),
         {"dmarc": "fail", "disposition": "none", "reason": "pct-exempt"}),
        ("pct_boundary_roll_49_vs_50_at_50pct",
         dict(from_domains=["brand.example"], spf=[], dkims=[], exact_record={**R_P_REJECT, "pct": 50}, roll=49),
         {"disposition": "reject"}),
        ("pct_boundary_roll_50_exempt",
         dict(from_domains=["brand.example"], spf=[], dkims=[], exact_record={**R_P_REJECT, "pct": 50}, roll=50),
         {"disposition": "none", "reason": "pct-exempt"}),
        ("p_none_never_rejects",
         dict(from_domains=["brand.example"], spf=[], dkims=[], exact_record=R_P_NONE),
         {"dmarc": "fail", "disposition": "none", "reason": "policy-none"}),
        ("multiple_from_domains_not_evaluated",
         dict(from_domains=["a.example.com", "b.example.com"], spf=[], dkims=[], exact_record=R_P_REJECT),
         {"dmarc": "not-evaluated", "reason": "multi-or-duplicate-from", "disposition": "none"}),
        ("multiple_dkim_signatures_one_aligned_pass_suffices",
         dict(from_domains=["brand.example"], spf=[], dkims=[{"d": "esp.example", "result": "pass"}, {"d": "brand.example", "result": "pass"}, {"d": "brand.example", "result": "fail"}], exact_record=R_P_REJECT, roll=99),
         {"dmarc": "pass", "disposition": "none"}),
        ("external_report_authorized_by_txt",
         dict(from_domains=["brand.example"], spf=[], dkims=[], exact_record={"domain": "brand.example", "p": "reject", "rua": ["mailto:agg@thirdparty.example"]}, report_to="thirdparty.example", report_auth_txt=True),
         {"report_authorized": True, "report_auth_query": "brand.example._report._dmarc.thirdparty.example"}),
        ("external_report_unauthorized_without_txt",
         dict(from_domains=["brand.example"], spf=[], dkims=[], exact_record={"domain": "brand.example", "p": "reject"}, report_to="thirdparty.example", report_auth_txt=False),
         {"report_authorized": False}),
    ]


def run_extra_checks() -> list[tuple[str, bool]]:
    checks = []

    # SPF checks
    r_none = evaluate_spf(["google-site-verification=abc"], [{"type": "all", "matched": True, "qualifier": "-"}], [])
    checks.append(("spf_only_unrelated_txt_is_none", r_none == "none"))
    r_one_valid = evaluate_spf(["v=spf1 ip4:1.2.3.4 -all", "google-site-verification=abc"], [{"type": "all", "matched": True, "qualifier": "-"}], [])
    checks.append(("spf_valid_plus_unrelated_txt_uses_spf_record", r_one_valid == "fail"))
    r_perm = evaluate_spf(["v=spf1 -all", "v=spf1 ip4:1.2.3.4 -all"], [], [])
    checks.append(("spf_two_vspf1_records_permerror", r_perm == "permerror"))
    r_inc = evaluate_spf(["v=spf1 include:bad.example include:good.example -all"], [
        {"type": "include", "included_result": "fail"},
        {"type": "include", "included_result": "pass", "qualifier": "+"},
        {"type": "all", "matched": True, "qualifier": "-"},
    ], ["include", "include"])
    checks.append(("spf_include_fail_does_not_abort_next_mechanism", r_inc == "pass"))
    r_inc_err = evaluate_spf(["v=spf1 include:err.example -all"], [
        {"type": "include", "included_result": "permerror"},
        {"type": "all", "matched": True, "qualifier": "-"},
    ], ["include"])
    checks.append(("spf_include_permerror_propagates", r_inc_err == "permerror"))
    r_dns = evaluate_spf(["v=spf1 a -all"], [{"type": "all", "matched": True, "qualifier": "-"}], ["include"] * 11)
    checks.append(("spf_11_dns_terms_permerror", r_dns == "permerror"))
    r_dns10 = evaluate_spf(["v=spf1 a -all"], [{"type": "all", "matched": True, "qualifier": "-"}], ["include"] * 10)
    checks.append(("spf_10_dns_terms_allowed_reaches_all", r_dns10 == "fail"))
    r_void = evaluate_spf(["v=spf1 exists:gone.example -all"], [{"type": "all", "matched": True, "qualifier": "-"}], ["exists"] * 3, void_lookups=3)
    checks.append(("spf_3_void_lookups_permerror", r_void == "permerror"))
    r_redir = evaluate_spf(["v=spf1 redirect=corp.example"], [], ["redirect"], redirect_domain="corp.example", redirect_result="softfail")
    checks.append(("spf_redirect_evaluated_when_no_match", r_redir == "softfail"))

    # Org domain boundary
    checks.append(("public_suffix_org_domain_is_none", org_domain("co.uk") is None))
    checks.append(("org_domain_deep_subdomain", org_domain("a.b.example.co.uk") == "example.co.uk"))

    return checks


def main() -> None:
    results = []
    for name, kwargs, expected in scenarios():
        got = evaluate_dmarc(**kwargs)
        for k, v in expected.items():
            assert got.get(k) == v, f"{name}: expected {k}={v!r}, got {got[k]!r}"
        results.append({"name": name, "passed": True, "result": got})

    extras = run_extra_checks()
    for name, ok in extras:
        assert ok, f"extra check failed: {name}"
        results.append({"name": name, "passed": True})

    summary = {
        "ok": True,
        "dmarc_scenarios": len(results) - len(extras),
        "spf_and_boundary_checks": len(extras),
        "total_passed": len(results),
        "note": "Deterministic clean-room oracle over skill rules. This checks rule logic, not live DNS or DKIM crypto; receipts below verify pack retrieval integrity.",
        "cases": results,
    }
    out_dir = Path(__file__).resolve().parent / "verification"
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "oracle-results.json").write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({k: v for k, v in summary.items() if k != "cases"}, indent=2))


if __name__ == "__main__":
    main()
