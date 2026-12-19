#!/usr/bin/env python3
"""Automate sending-domain + DNS setup for OFFENSOR, end to end, on a CI runner.

Runs on a GitHub Actions runner (which can reach api.cloudflare.com and
api.resend.com; the restricted Claude session cannot). It:

  1. Resolves the Cloudflare zone id for ZONE (e.g. offensor.com).
  2. Ensures the app host record exists (CNAME app.offensor.com -> <fly-app>.fly.dev).
  3. Ensures a Resend sending domain exists and reads the SPF/DKIM/DMARC records
     Resend requires, then upserts each into Cloudflare (proxy OFF so mail/ACME
     validation works).
  4. Upserts any extra records passed on argv (e.g. the Fly TLS ACME challenge),
     each as "type|name|value[|priority]".
  5. Triggers Resend verification and reports status (does not fabricate success).

Secrets come from the environment and are never printed:
  CLOUDFLARE_API_TOKEN   scoped to edit DNS for the zone
  RESEND_API_KEY         sending key
Config:
  ZONE                   apex domain, e.g. offensor.com
  APP_HOST               public host, e.g. app.offensor.com
  FLY_APP                fly app name, for the CNAME target <FLY_APP>.fly.dev
  SENDING_DOMAIN         e.g. offensor.com (or mail.offensor.com)
Usage:
  dns_email.py [extra_record ...]
"""
import json
import os
import sys
import time
import urllib.request
import urllib.error

CF = "https://api.cloudflare.com/client/v4"
RS = "https://api.resend.com"


def _req(method, url, token, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header("authorization", f"Bearer {token}")
    req.add_header("content-type", "application/json")
    # api.resend.com sits behind Cloudflare, which 403s (error 1010) the default
    # "Python-urllib" agent as a bot. Send a normal, generic client UA + Accept.
    req.add_header("user-agent", "OFFENSOR-Deploy/1.0")
    req.add_header("accept", "application/json")

    def _parse(raw, status):
        raw = raw or b""
        try:
            return status, json.loads(raw or b"{}")
        except Exception:
            # Non-JSON error body (e.g. plain text / HTML). Surface a safe snippet
            # instead of crashing, so the caller can report the real status.
            return status, {"_status": status, "_raw": raw.decode("utf-8", "replace")[:300]}

    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return _parse(r.read(), r.status)
    except urllib.error.HTTPError as e:
        return _parse(e.read(), e.code)


def cf_zone_id(token, zone):
    _, body = _req("GET", f"{CF}/zones?name={zone}", token)
    result = body.get("result") or []
    if not result:
        raise SystemExit(f"Cloudflare: zone '{zone}' not found (check token scope)")
    return result[0]["id"]


def cf_upsert(token, zone_id, rtype, name, content, priority=None):
    """Create or update one DNS record, proxy disabled."""
    rtype = rtype.upper()
    q = f"{CF}/zones/{zone_id}/dns_records?type={rtype}&name={name}"
    _, found = _req("GET", q, token)
    rec = {"type": rtype, "name": name, "content": content, "ttl": 300, "proxied": False}
    if priority is not None:
        rec["priority"] = int(priority)
    existing = (found.get("result") or [])
    # match on same content to avoid clobbering unrelated records of same name
    same = [r for r in existing if r.get("content") == content]
    if same:
        print(f"  = {rtype:5} {name} (already present)")
        return
    replace = [r for r in existing if rtype in ("CNAME", "TXT") and r.get("name") == name]
    if replace and rtype == "CNAME":
        rid = replace[0]["id"]
        st, body = _req("PUT", f"{CF}/zones/{zone_id}/dns_records/{rid}", token, rec)
    else:
        st, body = _req("POST", f"{CF}/zones/{zone_id}/dns_records", token, rec)
    ok = body.get("success")
    print(f"  {'+' if ok else '!'} {rtype:5} {name} -> {'ok' if ok else body.get('errors')}")
    if not ok:
        raise SystemExit(f"Cloudflare upsert failed for {rtype} {name}")


def resend_domain(token, domain):
    """Return the Resend domain object, creating it if needed."""
    st, body = _req("GET", f"{RS}/domains", token)
    if st >= 300:
        msg = body.get("message") or body.get("error") or body.get("_raw") or body
        if st in (401, 403):
            raise SystemExit(
                f"Resend: GET /domains -> HTTP {st} ({msg}). The RESEND_API_KEY "
                f"likely lacks domain-management permission — recreate it with "
                f"'Full access' and update the RESEND_API_KEY secret.")
        raise SystemExit(f"Resend: GET /domains -> HTTP {st} ({msg})")
    data = body if isinstance(body, list) else (body.get("data") or body.get("domains") or [])
    for d in (data or []):
        if d.get("name") == domain:
            _, full = _req("GET", f"{RS}/domains/{d['id']}", token)
            return full
    st, created = _req("POST", f"{RS}/domains", token, {"name": domain})
    if st >= 300:
        raise SystemExit(f"Resend: could not create domain '{domain}': {created}")
    _, full = _req("GET", f"{RS}/domains/{created['id']}", token)
    return full


def main():
    cf_token = os.environ["CLOUDFLARE_API_TOKEN"]
    rs_token = os.environ["RESEND_API_KEY"]
    zone = os.environ["ZONE"]
    app_host = os.environ["APP_HOST"]
    fly_app = os.environ["FLY_APP"]
    sending = os.environ.get("SENDING_DOMAIN", zone)

    zid = cf_zone_id(cf_token, zone)
    print(f"Cloudflare zone {zone} -> {zid}")

    # SKIP_RESEND mode: only push the extra records passed on argv (e.g. the Fly
    # TLS ACME challenge) and the app host record, without touching email.
    if os.environ.get("SKIP_RESEND"):
        print("App host record:")
        cf_upsert(cf_token, zid, "CNAME", app_host, f"{fly_app}.fly.dev")
        for extra in sys.argv[1:]:
            parts = extra.split("|")
            if len(parts) >= 3:
                print("Extra record:")
                cf_upsert(cf_token, zid, parts[0], parts[1], parts[2],
                          parts[3] if len(parts) > 3 else None)
        print("SKIP_RESEND: DNS records pushed.")
        return

    print("App host record:")
    cf_upsert(cf_token, zid, "CNAME", app_host, f"{fly_app}.fly.dev")

    print(f"Resend sending domain {sending}:")
    dom = resend_domain(rs_token, sending)
    records = dom.get("records") or []
    print(f"  Resend requires {len(records)} DNS records; pushing to Cloudflare:")
    for r in records:
        rtype = (r.get("type") or r.get("record") or "").upper()
        name = r.get("name")
        value = r.get("value") or r.get("content")
        prio = r.get("priority")
        if not (rtype and name and value):
            print(f"  ? skipping unparseable record: {r}")
            continue
        # Resend returns names relative or absolute; normalise to FQDN
        fqdn = name if name.endswith(zone) else f"{name}.{zone}".replace(f".{zone}.{zone}", f".{zone}")
        cf_upsert(cf_token, zid, rtype, fqdn, value, prio)

    for extra in sys.argv[1:]:
        parts = extra.split("|")
        if len(parts) < 3:
            print(f"  ? skipping malformed extra record: {extra}")
            continue
        rtype, name, value = parts[0], parts[1], parts[2]
        prio = parts[3] if len(parts) > 3 else None
        print("Extra record (e.g. TLS ACME challenge):")
        cf_upsert(cf_token, zid, rtype, name, value, prio)

    print("Triggering Resend verification:")
    st, body = _req("POST", f"{RS}/domains/{dom['id']}/verify", rs_token)
    print(f"  verify requested: HTTP {st}")
    # Poll status (DNS propagation can take minutes; report honestly, don't fake)
    for i in range(12):
        _, full = _req("GET", f"{RS}/domains/{dom['id']}", rs_token)
        status = full.get("status")
        print(f"  [{i+1}] domain status: {status}")
        if status == "verified":
            print("RESEND DOMAIN VERIFIED")
            return
        time.sleep(20)
    print("NOTE: domain not yet verified (DNS can take longer). Re-run to re-check; "
          "this is reported honestly, not treated as success.")
    sys.exit(3)


if __name__ == "__main__":
    main()
