#!/usr/bin/env python3
"""Exercise Yuletide in a real Android WebView and assert full-screen rendering."""
from __future__ import annotations

import json
import re
import subprocess
import time
from pathlib import Path
from xml.etree import ElementTree

from PIL import Image

OUT = Path("emulator-artifacts")
OUT.mkdir(exist_ok=True)


def adb(*args: str, check: bool = True, timeout: int = 20) -> str:
    try:
        p = subprocess.run(["adb", *args], text=True, stdout=subprocess.PIPE,
                           stderr=subprocess.STDOUT, check=check, timeout=timeout)
        return p.stdout
    except subprocess.TimeoutExpired as error:
        if check:
            raise RuntimeError(f"adb command timed out after {timeout}s: {args}") from error
        return ""


def screenshot(name: str) -> Path:
    p = subprocess.run(["adb", "exec-out", "screencap", "-p"],
                       stdout=subprocess.PIPE, check=True)
    path = OUT / name
    path.write_bytes(p.stdout)
    print(f"Captured {path} ({len(p.stdout)} bytes)")
    return path


def hierarchy(name: str) -> ElementTree.Element | None:
    # WebView accessibility trees can be slow to materialize; never let a dump
    # block the emulator run indefinitely. Coordinate fallbacks remain available.
    adb("shell", "uiautomator", "dump", "/sdcard/elnora-window.xml", check=False, timeout=6)
    xml = adb("shell", "cat", "/sdcard/elnora-window.xml", check=False, timeout=4)
    (OUT / name).write_text(xml, encoding="utf-8")
    start = xml.find("<hierarchy")
    end = xml.rfind("</hierarchy>")
    if start < 0 or end < 0:
        return None
    return ElementTree.fromstring(xml[start:end + len("</hierarchy>")])


def tap(label: str, fallback: tuple[int, int]) -> None:
    for _ in range(3):
        root = hierarchy(f"hierarchy-{re.sub('[^a-z]+', '-', label.lower())}.xml")
        candidates = []
        if root is not None:
            for node in root.iter("node"):
                value = (node.get("text", "") + " " + node.get("content-desc", "")).casefold()
                bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds", ""))
                if label.casefold() in value and bounds:
                    x1, y1, x2, y2 = map(int, bounds.groups())
                    if x2 > x1 and y2 > y1:
                        candidates.append((node.get("clickable") == "true",
                                           (x1 + x2) // 2, (y1 + y2) // 2, value.strip()))
        if candidates:
            candidates.sort(key=lambda c: c[0], reverse=True)
            _, x, y, value = candidates[0]
            print(f"Tap {label!r} using accessibility node {value!r} at {x},{y}")
        else:
            x, y = fallback
            print(f"No accessibility node for {label!r}; use known 720x1600 position {x},{y}")
        adb("shell", "input", "tap", str(x), str(y))
        time.sleep(2)
        # A tap changes route/theme; the next hierarchy should reflect it.
        if label == "Yuletide" or label == "Settings":
            return
    raise AssertionError(f"Unable to tap {label}")


def assert_green_canvas(path: Path, label: str) -> dict[str, float]:
    image = Image.open(path).convert("RGB")
    width, height = image.size
    crop = image.crop((int(width * .04), int(height * .55),
                       int(width * .96), int(height * .91)))
    pixels = list(crop.getdata())
    green = sum(1 for r, g, b in pixels if r < 105 and g < 150 and b < 115 and g > r * 1.15)
    cream = sum(1 for r, g, b in pixels if r > 220 and g > 220 and b > 195)
    result = {"green_ratio": round(green / max(1, len(pixels)), 4),
              "cream_ratio": round(cream / max(1, len(pixels)), 4)}
    print(f"{label}: {json.dumps(result)}")
    if result["green_ratio"] < .55 or result["cream_ratio"] > .20:
        raise AssertionError(f"{label} is not full-screen Yuletide green: {result}")
    return result


def main() -> None:
    adb("shell", "wm", "size", "720x1600")
    adb("shell", "wm", "density", "320")
    adb("shell", "am", "start", "-n", "com.elnora.answerbook/.MainActivity")
    time.sleep(9)  # Wait for native splash and the intro hand-off.
    screenshot("01-library-before-theme.png")

    tap("Settings", (235, 545))
    screenshot("02-settings-before-theme.png")

    tap("Yuletide", (445, 142))
    time.sleep(2)
    settings = screenshot("03-settings-yuletide.png")
    settings_stats = assert_green_canvas(settings, "Settings / Yuletide")

    adb("shell", "input", "keyevent", "4")
    time.sleep(2)
    library = screenshot("04-library-yuletide.png")
    library_stats = assert_green_canvas(library, "Library / Yuletide")

    (OUT / "visual-assertions.json").write_text(
        json.dumps({"settings": settings_stats, "library": library_stats}, indent=2),
        encoding="utf-8",
    )
    print("ANDROID_EMULATOR_THEME_SMOKE_TEST=PASS")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        screenshot("failure-state.png")
        raise
