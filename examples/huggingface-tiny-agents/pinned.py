# SPDX-License-Identifier: Apache-2.0
"""Read one complete, short rule through Tiny Agents' registered MCP routes."""

TOOLS = ("knolo_status", "knolo_verify", "knolo_search", "knolo_get")


class Refused(ValueError):
    """The caller must not choose a schedule with this evidence."""


async def call(agent, name, **args):
    result = await agent.sessions[name].call_tool(name, args)
    if result.isError or not isinstance(result.structuredContent, dict):
        raise Refused(f"{name} failed or returned no structured result")
    return result.structuredContent


def one(rows, label):
    if len(rows) != 1:
        raise Refused(f"expected one {label}")
    return rows[0]


async def read_rule(agent, pin):
    """Use a locally approved mount, never a pin inferred from discovery."""
    routes = [agent.sessions.get(name) for name in TOOLS]
    if routes[0] is None or any(route is not routes[0] for route in routes):
        raise Refused("missing or split Knolo tool routes")

    image, root = pin["id"], pin["stateRoot"]
    status = await call(agent, "knolo_status")
    visible = [m for m in status["mounts"] if m["imageId"] == image]
    mount = one(visible, "visible mount")
    if mount["status"] != "ready" or mount["stateRoot"] != root:
        raise Refused("unexpected mount version")

    check = await call(agent, "knolo_verify", imageId=image)
    verified = one(check["results"], "verification")
    if (
        verified["valid"] is not True
        or verified["imageId"] != image
        or verified["stateRoot"] != root
        or verified["byteSha256"] != pin["sha256"]
        or verified.get("stale")
    ):
        raise Refused("pin check failed")

    found = await call(
        agent, "knolo_search", query="headroom", imageIds=[image], limit=2
    )
    hit = one(found["hits"], "rule")
    receipt = one(found["receipts"], "receipt")
    keys = ("imageId", "stateRoot", "receiptId", "planRoot", "resultRoot", "match")
    if (
        hit["imageId"] != image
        or hit["stateRoot"] != root
        or hit["match"] != "all"
        or any(hit[key] != receipt[key] for key in keys)
    ):
        raise Refused("unbound search result")

    page = await call(
        agent, "knolo_get", imageId=image, stateRoot=root, objectId=hit["objectId"]
    )
    span = ("imageId", "stateRoot", "objectId", "start", "end")
    if (
        any(page[key] != hit[key] for key in span)
        or page["content"] != hit["excerpt"]
        or page["start"] != 0
        or page["end"] != len(page["content"].encode("utf-8"))
    ):
        raise Refused("read differs from the cited bytes")
    return {**page, "receiptId": hit["receiptId"]}
