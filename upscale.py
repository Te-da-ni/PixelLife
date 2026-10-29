"""Offline image super-resolution using OpenCV's pretrained FSRCNN models.

The first invocation for a particular scale downloads a small TensorFlow .pb
weight file into ./models. Every later invocation is fully offline.
"""

from __future__ import annotations

import argparse
import sys
import urllib.error
import urllib.request
from pathlib import Path

import cv2
import numpy as np

MODEL_URLS = {
    2: "https://github.com/Saafke/FSRCNN_Tensorflow/raw/master/models/FSRCNN_x2.pb",
    3: "https://github.com/Saafke/FSRCNN_Tensorflow/raw/master/models/FSRCNN_x3.pb",
    4: "https://github.com/Saafke/FSRCNN_Tensorflow/raw/master/models/FSRCNN_x4.pb",
}
SUPPORTED_OUTPUTS = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}


def download_model(scale: int, models_dir: Path) -> Path:
    """Return the local FSRCNN model, downloading it once if it is absent."""
    model_path = models_dir / f"FSRCNN_x{scale}.pb"
    if model_path.is_file() and model_path.stat().st_size > 0:
        return model_path

    models_dir.mkdir(parents=True, exist_ok=True)
    temporary_path = model_path.with_suffix(".part")
    print(f"Downloading the FSRCNN ×{scale} model (one-time setup)…")
    try:
        # A temporary file prevents a partial download from being used as a model.
        with urllib.request.urlopen(MODEL_URLS[scale], timeout=60) as response:
            if response.status != 200:
                raise RuntimeError(f"Model server returned HTTP {response.status}.")
            with temporary_path.open("wb") as destination:
                while chunk := response.read(1024 * 1024):
                    destination.write(chunk)
        if temporary_path.stat().st_size < 1024:
            raise RuntimeError("Downloaded model is unexpectedly small.")
        temporary_path.replace(model_path)
        return model_path
    except (OSError, urllib.error.URLError, RuntimeError) as error:
        temporary_path.unlink(missing_ok=True)
        raise RuntimeError(
            "Could not obtain the FSRCNN model. Check your internet connection, "
            "or place the matching .pb model in the models directory manually."
        ) from error


def read_image(path: Path) -> np.ndarray:
    """Load an image safely, including Windows paths containing non-ASCII text."""
    if not path.is_file():
        raise FileNotFoundError(f"Input image does not exist: {path}")
    try:
        # imdecode + fromfile is more reliable than imread for Unicode Windows paths.
        image = cv2.imdecode(np.fromfile(str(path), dtype=np.uint8), cv2.IMREAD_UNCHANGED)
    except OSError as error:
        raise RuntimeError(f"Cannot read input file: {error}") from error
    if image is None or image.size == 0:
        raise ValueError("OpenCV could not decode this file as a supported image.")
    return image


def write_image(path: Path, image: np.ndarray) -> None:
    """Encode then save an image, raising an actionable exception on failure."""
    extension = path.suffix.lower()
    if extension not in SUPPORTED_OUTPUTS:
        raise ValueError(f"Unsupported output extension '{extension}'. Use PNG, JPG, WEBP, BMP, or TIFF.")
    path.parent.mkdir(parents=True, exist_ok=True)
    ok, encoded = cv2.imencode(extension, image)
    if not ok:
        raise RuntimeError(f"OpenCV could not encode the result as {extension}.")
    try:
        encoded.tofile(str(path))
    except OSError as error:
        raise RuntimeError(f"Could not save output to '{path}': {error}") from error


def sharpen_luminance(image: np.ndarray, strength: float, radius: float) -> np.ndarray:
    """Counter mild optical blur without creating colour halos.

    This is an unsharp mask applied to the L (lightness) channel in Lab colour
    space. It restores local edge contrast after super-resolution while leaving
    the A/B colour channels unchanged. It cannot recover detail that was never
    captured, but it visibly improves soft lens focus and resampling blur.
    """
    if strength == 0:
        return image
    if image.ndim == 2:
        blurred = cv2.GaussianBlur(image, (0, 0), radius)
        return cv2.addWeighted(image, 1.0 + strength, blurred, -strength, 0)

    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    lightness, green_red, blue_yellow = cv2.split(lab)
    blurred = cv2.GaussianBlur(lightness, (0, 0), radius)
    sharpened = cv2.addWeighted(lightness, 1.0 + strength, blurred, -strength, 0)
    return cv2.cvtColor(cv2.merge((sharpened, green_red, blue_yellow)), cv2.COLOR_LAB2BGR)


def super_resolve(image: np.ndarray, model_path: Path, scale: int, sharpen: float, blur_radius: float) -> np.ndarray:
    """Upscale an image, then apply controlled luminance-only deblurring."""
    if not hasattr(cv2, "dnn_superres"):
        raise RuntimeError(
            "cv2.dnn_superres is unavailable. Install opencv-contrib-python, "
            "not opencv-python."
        )

    alpha = None
    if image.ndim == 2:  # FSRCNN expects a three-channel BGR input.
        source = cv2.cvtColor(image, cv2.COLOR_GRAY2BGR)
        was_gray = True
    elif image.shape[2] == 4:
        source, alpha = image[:, :, :3], image[:, :, 3]
        was_gray = False
    elif image.shape[2] == 3:
        source, was_gray = image, False
    else:
        raise ValueError(f"Unsupported image channel count: {image.shape[2]}")

    try:
        engine = cv2.dnn_superres.DnnSuperResImpl_create()
        engine.readModel(str(model_path))
        engine.setModel("fsrcnn", scale)
        result = engine.upsample(source)
    except cv2.error as error:
        raise RuntimeError(f"OpenCV could not run the FSRCNN model: {error}") from error

    if was_gray:
        result = cv2.cvtColor(result, cv2.COLOR_BGR2GRAY)
        return sharpen_luminance(result, sharpen, blur_radius)

    result = sharpen_luminance(result, sharpen, blur_radius)
    if alpha is not None:
        # Neural SR is applied to colour; cubic interpolation is appropriate for alpha.
        enlarged_alpha = cv2.resize(alpha, (result.shape[1], result.shape[0]), interpolation=cv2.INTER_CUBIC)
        return cv2.merge((*cv2.split(result), enlarged_alpha))
    return result


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Upscale an image locally with OpenCV FSRCNN.")
    parser.add_argument("input", type=Path, help="Source image path")
    parser.add_argument("output", type=Path, help="Destination image path (for example output.png)")
    parser.add_argument("--scale", type=int, choices=(2, 3, 4), default=3, help="FSRCNN scale factor (default: 3)")
    parser.add_argument(
        "--sharpen", type=float, default=0.75,
        help="Edge restoration amount, 0.0–2.0 (default: 0.75; use 0 to disable)",
    )
    parser.add_argument(
        "--blur-radius", type=float, default=1.2,
        help="Estimated optical-blur radius in pixels, >0 (default: 1.2)",
    )
    parser.add_argument("--models-dir", type=Path, default=Path("models"), help="Directory holding downloaded .pb models")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    try:
        if not 0 <= args.sharpen <= 2:
            raise ValueError("--sharpen must be between 0.0 and 2.0.")
        if args.blur_radius <= 0:
            raise ValueError("--blur-radius must be greater than zero.")
        model = download_model(args.scale, args.models_dir)
        image = read_image(args.input)
        result = super_resolve(image, model, args.scale, args.sharpen, args.blur_radius)
        write_image(args.output, result)
        print(f"Done: {args.input} → {args.output} ({result.shape[1]}×{result.shape[0]} pixels)")
        return 0
    except (FileNotFoundError, ValueError, RuntimeError) as error:
        print(f"Error: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
