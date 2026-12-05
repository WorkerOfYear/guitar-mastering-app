"""The app's one way out to the internet: a proxy at egress:3128 (HTTP and SOCKS5) whose traffic leaves through the VPN
in $EGRESS_DIR (README.md). On start it reads the vpn* file there, turns it into a sing-box config with hiddify-core and
runs it. With no vpn* file the proxy goes out directly, so the app keeps working while there is no VPN.
Changing the VPN: replace the file, then `docker restart egress`. Nothing here ever prints keys or links."""
import base64
import glob
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
import zlib

CORE = os.environ.get("HIDDIFY_CORE", "/usr/local/bin/hiddify-core")
CONFIG_DIR = "/config"
PORT = int(os.environ.get("PORT", "3128"))
TEST_URL = "https://www.gstatic.com/generate_204"
SUB_AGENT = "HiddifyNext/4.0.0 (linux) like ClashMeta v2ray sing-box"
# Outbounds a subscription brings along that are not servers.
NOT_SERVERS = {"direct", "block", "dns", "selector", "urltest"}


def log(*parts):
    print("egress:", *parts, flush=True)


def vpn_file():
    files = sorted(f for f in glob.glob(f"{CONFIG_DIR}/vpn*") if os.path.isfile(f))
    if len(files) > 1:
        log(f"в {CONFIG_DIR} несколько файлов vpn*, беру {os.path.basename(files[0])}")
    return files[0] if files else None


def parse_with_core(text):
    """Share links, a subscription's body, a WireGuard/AmneziaWG .conf → sing-box endpoints and outbounds."""
    with tempfile.TemporaryDirectory() as tmp:
        src, out = os.path.join(tmp, "vpn.txt"), os.path.join(tmp, "vpn.json")
        with open(src, "w", encoding="utf-8") as f:
            f.write(text)
        r = subprocess.run([CORE, "parse", src, "-o", out], capture_output=True, text=True)
        if r.returncode != 0 or not os.path.exists(out):
            sys.exit(f"egress: hiddify-core не смог разобрать VPN-файл ({(r.stderr or r.stdout).strip()[-300:]})")
        with open(out, encoding="utf-8") as f:
            return json.load(f)


def xray_vless(ob):
    """An Xray VLESS outbound (TCP, Reality or TLS) → a sing-box one."""
    server = ob["settings"]["vnext"][0]
    user = server["users"][0]
    stream = ob.get("streamSettings", {})
    if stream.get("network", "tcp") not in ("tcp", "raw"):
        sys.exit(f"egress: транспорт XRay «{stream.get('network')}» пока не поддержан — выбери в Amnezia TCP")
    out = {"type": "vless", "server": server["address"], "server_port": int(server["port"]), "uuid": user["id"]}
    if user.get("flow"):
        out["flow"] = user["flow"]
    security = stream.get("security", "none")
    if security in ("reality", "tls"):
        s = stream.get(f"{security}Settings", {})
        tls = {"enabled": True, "server_name": s.get("serverName", "")}
        if s.get("fingerprint"):
            tls["utls"] = {"enabled": True, "fingerprint": s["fingerprint"]}
        if security == "reality":
            tls["reality"] = {"enabled": True, "public_key": s["publicKey"], "short_id": s.get("shortId", "")}
        out["tls"] = tls
    return out


def amnezia_key(text):
    """An Amnezia vpn:// key (the app's "Поделиться" → key): base64url of qCompress'd JSON — 4 bytes of length, then
    zlib. An AmneziaWG/WireGuard container carries the ready .conf text in last_config (returned as text, for
    hiddify-core to parse); an XRay one carries Xray's own JSON, turned here into sing-box outbounds."""
    body = text[len("vpn://"):]
    raw = base64.urlsafe_b64decode(body + "=" * (-len(body) % 4))
    try:
        raw = zlib.decompress(raw[4:])
    except zlib.error:
        pass
    key = json.loads(raw)
    found = []
    for c in key.get("containers", []):
        found.append(c.get("container"))
        for proto in ("awg", "wireguard"):
            last = (c.get(proto) or {}).get("last_config")
            if last:
                conf = json.loads(last).get("config", "")
                if "[Interface]" in conf:
                    return conf
        last = (c.get("xray") or {}).get("last_config")
        if last:
            vless = [xray_vless(o) for o in json.loads(last).get("outbounds", []) if o.get("protocol") == "vless"]
            if vless:
                return {"outbounds": vless}
    sys.exit(f"egress: в ключе vpn:// нет поддержанного протокола (в ключе: {', '.join(map(str, found)) or 'нет'})")


def servers(path):
    with open(path, encoding="utf-8-sig") as f:
        text = f.read().strip()
    if text.startswith("vpn://"):
        log("ключ Amnezia vpn://")
        text = amnezia_key(text)
        if isinstance(text, dict):
            return list(text.get("endpoints", [])), list(text.get("outbounds", []))
    if text.startswith(("http://", "https://")) and "\n" not in text:
        log("загружаю подписку")
        req = urllib.request.Request(text, headers={"User-Agent": SUB_AGENT})
        text = urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace").strip()
    data = json.loads(text) if text.startswith("{") else parse_with_core(text)
    endpoints = list(data.get("endpoints", []))
    outbounds = [o for o in data.get("outbounds", []) if o.get("type") not in NOT_SERVERS]
    return endpoints, outbounds


def config(endpoints, outbounds):
    for i, server in enumerate(endpoints + outbounds, 1):
        server["tag"] = f"vpn-{i}"
    tags = [s["tag"] for s in endpoints + outbounds]
    extra = []
    if len(tags) > 1:
        # Several servers: use whichever answers fastest, re-checked every few minutes.
        extra = [{"type": "urltest", "tag": "vpn", "outbounds": tags, "url": TEST_URL, "interval": "5m"}]
        final = "vpn"
    else:
        final = tags[0] if tags else "direct"
    dns = ({"type": "tcp", "tag": "dns", "server": "1.1.1.1", "detour": final} if tags else {"type": "local", "tag": "dns"})
    return {
        "log": {"level": os.environ.get("LOG_LEVEL", "warn")},
        "dns": {"servers": [dns], "final": "dns"},
        "inbounds": [{"type": "mixed", "tag": "in", "listen": "0.0.0.0", "listen_port": PORT}],
        "endpoints": endpoints,
        "outbounds": extra + outbounds + [{"type": "direct", "tag": "direct"}],
        "route": {
            "rules": [{"ip_is_private": True, "outbound": "direct"}],
            "final": final,
            "default_domain_resolver": "dns",
        },
    }


def main():
    path = vpn_file()
    endpoints, outbounds = servers(path) if path else ([], [])
    count = len(endpoints) + len(outbounds)
    if path and not count:
        sys.exit(f"egress: в {os.path.basename(path)} не нашлось ни одного VPN-сервера")
    kinds = sorted({s.get("type") for s in endpoints + outbounds})
    log(f"VPN из {os.path.basename(path)}: серверов {count} ({', '.join(kinds)})" if path
        else f"VPN не задан (нет {CONFIG_DIR}/vpn*) — выход напрямую")
    cfg = "/tmp/egress.json"
    with open(cfg, "w", encoding="utf-8") as f:
        json.dump(config(endpoints, outbounds), f)
    os.chmod(cfg, 0o600)
    log(f"прокси на :{PORT}")
    os.execv(CORE, [CORE, "srun", "-c", cfg])


if __name__ == "__main__":
    main()
