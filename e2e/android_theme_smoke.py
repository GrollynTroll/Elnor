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
                       stdout=subprocess.PIPE, check=True, timeout=20)
    path = OUT / name
    path.write_bytes(p.stdout)
    print(f"Captured {path} ({len(p.stdout)} bytes)")
    return path


def tap(label: str, position: tuple[int, int]) -> None:
    x, y = position
    print(f"Tap {label!r} at calibrated 720x1600 point {x},{y}")
    adb("shell", "input", "tap", str(x), str(y), timeout=12)
    time.sleep(2)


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


def assert_library_content(path: Path) -> dict[str, float]:
    image = Image.open(path).convert("RGB")
    width, height = image.size
    crop = image.crop((int(width * .04), int(height * .08),
                       int(width * .96), int(height * .50)))
    pixels = list(crop.getdata())
    # The dark/green background alone must not count as a rendered Library.
    # Require the Elnora wordmark, shelf controls, and/or empty-state copy to
    # have painted in the upper half of the page.
    bright = sum(1 for r, g, b in pixels if r + g + b > 420)
    gold = sum(1 for r, g, b in pixels if r > 150 and g > 90 and b < 140 and r > g * 1.1)
    result = {
        "bright_content_ratio": round(bright / max(1, len(pixels)), 4),
        "gold_content_ratio": round(gold / max(1, len(pixels)), 4),
    }
    print(f"Library content assertion: {json.dumps(result)}")
    if result["bright_content_ratio"] < .035 or result["gold_content_ratio"] < .01:
        raise AssertionError(
            f"Library is still loading or its controls/text did not render: {result}"
        )
    return result


def main() -> None:
    adb("shell", "wm", "size", "720x1600")
    adb("shell", "wm", "density", "320")
    adb("shell", "am", "start", "-n", "com.elnora.answerbook/.MainActivity")
    time.sleep(9)  # Wait for native splash and the intro hand-off.
    screenshot("01-library-before-theme.png")

    # FAB is fixed to the lower-right corner; Settings is its middle menu item.
    tap("Open menu", (626, 1458))
    tap("Settings", (570, 1175))
    screenshot("02-settings-before-theme.png")

    # Three theme books are centered in the Settings shelf; Yuletide is the third.
    tap("Yuletide", (596, 470))
    time.sleep(2)
    settings = screenshot("03-settings-yuletide.png")
    settings_stats = assert_green_canvas(settings, "Settings / Yuletide")

    # Use Elnora's in-app back arrow. A system Back key can finish the
    # Android Activity and leave only its native green window behind.
    tap("Back to Library", (68, 132))
    # FolderList reads the local database asynchronously after the route change.
    time.sleep(5)
    library = screenshot("04-library-yuletide.png")
    library_stats = assert_green_canvas(library, "Library / Yuletide")
    library_content = assert_library_content(library)

    (OUT / "visual-assertions.json").write_text(
        json.dumps({"settings": settings_stats, "library": library_stats,
                    "library_content": library_content}, indent=2),
        encoding="utf-8",
    )
    print("ANDROID_EMULATOR_THEME_SMOKE_TEST=PASS")


if __name__ == "__main__":
    try:
        main()
    except Exception:
        screenshot("failure-state.png")
        raise
