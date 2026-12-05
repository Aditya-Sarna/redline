"""Encode the Redline and Sovereign openings as H.264 video, which browsers decode in hardware and play smoothly.

Redline: the first 2 seconds of the tiger film at its own 24 fps. Sovereign: the 10 fps GIF raised to 30 fps with
two in-between frames per step, made by optical flow (each frame warped half-way towards the next), so motion is smooth.
Usage: uv run --no-project --with opencv-python-headless python _studio/encode_openings.py <redline.mp4> <sovereign.gif> <out-dir>
"""
import sys
from pathlib import Path

import cv2
import numpy as np


def writer(path: Path, fps: float, size: tuple[int, int]) -> cv2.VideoWriter:
    path.unlink(missing_ok=True)  # the encoder will not overwrite a file
    w = cv2.VideoWriter(str(path), cv2.CAP_AVFOUNDATION, cv2.VideoWriter_fourcc(*"avc1"), fps, size)
    w.set(cv2.VIDEOWRITER_PROP_QUALITY, 0.75)
    assert w.isOpened(), path
    return w


def frames(path: str) -> list[np.ndarray]:
    cap, out = cv2.VideoCapture(path), []
    while True:
        ok, f = cap.read()
        if not ok:
            return out
        out.append(f)


def tween(a: np.ndarray, b: np.ndarray, t: float, dis) -> np.ndarray:
    ga, gb = cv2.cvtColor(a, cv2.COLOR_BGR2GRAY), cv2.cvtColor(b, cv2.COLOR_BGR2GRAY)
    fab, fba = dis.calc(ga, gb, None), dis.calc(gb, ga, None)
    h, w = ga.shape
    gx, gy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    wa = cv2.remap(a, gx + t * fba[..., 0], gy + t * fba[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    wb = cv2.remap(b, gx + (1 - t) * fab[..., 0], gy + (1 - t) * fab[..., 1], cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    return cv2.addWeighted(wa, 1 - t, wb, t, 0)


def main() -> None:
    red, sov, out = sys.argv[1], sys.argv[2], Path(sys.argv[3])
    f = frames(red)[:48]
    w = writer(out / "redline-opening.mp4", 24, (f[0].shape[1], f[0].shape[0]))
    for x in f:
        w.write(x)
    w.release()

    g = [cv2.resize(x, None, fx=2, fy=2, interpolation=cv2.INTER_CUBIC) for x in frames(sov)]
    dis = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    w = writer(out / "sovereign-opening.mp4", 30, (g[0].shape[1], g[0].shape[0]))
    for a, b in zip(g, g[1:], strict=False):
        w.write(a)
        for t in (1 / 3, 2 / 3):
            w.write(tween(a, b, t, dis))
    w.write(g[-1])
    w.release()
    for name in ("redline-opening.mp4", "sovereign-opening.mp4"):
        faststart(out / name)
    print(len(f), "redline frames;", 3 * len(g) - 2, "sovereign frames")


def faststart(path: Path) -> None:
    """Move the index (moov) in front of the media data so playback starts before the whole file has downloaded."""
    import struct
    data = path.read_bytes()
    atoms, i = [], 0
    while i < len(data):
        size, kind = struct.unpack(">I4s", data[i:i + 8])
        size = struct.unpack(">Q", data[i + 8:i + 16])[0] if size == 1 else (size or len(data) - i)
        atoms.append((kind, data[i:i + size]))
        i += size
    kinds = [k for k, _ in atoms]
    if kinds.index(b"moov") < kinds.index(b"mdat"):
        return
    moov = bytearray(dict(atoms)[b"moov"])
    shift = len(moov)

    def patch(buf: bytearray, start: int, end: int) -> None:
        j = start
        while j < end:
            size, kind = struct.unpack(">I4s", buf[j:j + 8])
            if kind in (b"trak", b"mdia", b"minf", b"stbl"):
                patch(buf, j + 8, j + size)
            elif kind in (b"stco", b"co64"):
                n = struct.unpack(">I", buf[j + 12:j + 16])[0]
                w, fmt = (4, ">I") if kind == b"stco" else (8, ">Q")
                for e in range(n):
                    o = j + 16 + e * w
                    buf[o:o + w] = struct.pack(fmt, struct.unpack(fmt, buf[o:o + w])[0] + shift)
            j += size

    patch(moov, 8, len(moov))
    rest = [(k, a) for k, a in atoms if k != b"moov"]
    ftyp = [a for k, a in rest if k == b"ftyp"]
    others = [a for k, a in rest if k != b"ftyp"]
    path.write_bytes(b"".join(ftyp) + bytes(moov) + b"".join(others))


if __name__ == "__main__":
    main()
