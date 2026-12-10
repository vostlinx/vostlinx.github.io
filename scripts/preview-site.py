#!/usr/bin/env python3
"""Own the preview process groups and clean them up on every exit path."""
import os
from pathlib import Path
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent.parent
PORT = 2611
children = []


class StopPreview(Exception):
    pass


def interrupted(signum, frame):
    raise StopPreview()


def listeners():
    result = subprocess.run(
        ["lsof", "-nP", "-t", f"-iTCP:{PORT}", "-sTCP:LISTEN"],
        capture_output=True, text=True,
    )
    if result.returncode not in (0, 1):
        raise RuntimeError(result.stderr.strip() or "无法检查预览端口")
    return {int(pid) for pid in result.stdout.split()}


def free_port():
    occupied = listeners()
    if not occupied:
        return
    print(f"端口 {PORT} 已被占用，正在结束进程：" + ", ".join(map(str, sorted(occupied))), flush=True)
    for pid in occupied:
        try:
            os.kill(pid, signal.SIGTERM)
        except ProcessLookupError:
            pass
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline:
        if not (listeners() & occupied):
            break
        time.sleep(0.1)
    for pid in listeners() & occupied:
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    deadline = time.monotonic() + 2
    while listeners():
        if time.monotonic() >= deadline:
            raise RuntimeError(f"端口 {PORT} 仍被占用，无法启动预览")
        time.sleep(0.1)


def spawn(args):
    child = subprocess.Popen(args, cwd=ROOT, start_new_session=True)
    children.append(child)
    return child


def send_group(child, sig):
    try:
        os.killpg(child.pid, sig)
    except ProcessLookupError:
        pass


def cleanup():
    # Include watcher build descendants, even if their immediate parent exited.
    for child in children:
        send_group(child, signal.SIGTERM)
    deadline = time.monotonic() + 2
    while time.monotonic() < deadline and any(child.poll() is None for child in children):
        time.sleep(0.05)
    for child in children:
        send_group(child, signal.SIGKILL)
    for child in children:
        child.wait()


def main():
    signal.signal(signal.SIGINT, interrupted)
    signal.signal(signal.SIGTERM, interrupted)
    try:
        free_port()
        build = spawn(["node", str(ROOT / "scripts/build-site.mjs")])
        if build.wait() != 0:
            return 1
        server = spawn([sys.executable, "-m", "http.server", str(PORT),
                        "--bind", "127.0.0.1", "--directory", str(ROOT)])
        # Report success only after the HTTP server actually binds the port.
        deadline = time.monotonic() + 5
        while server.pid not in listeners():
            if server.poll() is not None:
                raise RuntimeError("预览服务器启动失败")
            if time.monotonic() >= deadline:
                raise RuntimeError("预览服务器启动超时")
            time.sleep(0.1)
        watcher = spawn(["node", str(ROOT / "scripts/watch-site.mjs")])
        print(f"Vostlinx 官网本地预览：http://localhost:{PORT}\n"
              "保存源码或替换截图后自动生成，刷新浏览器即可。\n"
              "按 Ctrl+C 停止服务。", flush=True)
        while server.poll() is None and watcher.poll() is None:
            time.sleep(0.2)
        raise RuntimeError("预览服务器或文件监听进程意外退出")
    except StopPreview:
        print("\n正在停止预览服务……", flush=True)
        return 0
    except (OSError, RuntimeError) as error:
        print(f"预览启动失败：{error}", file=sys.stderr)
        return 1
    finally:
        signal.signal(signal.SIGINT, signal.SIG_IGN)
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        cleanup()


if __name__ == "__main__":
    sys.exit(main())
