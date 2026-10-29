# PixelLift — offline Python super-resolution

`upscale.py` is a functional command-line image upscaler based on OpenCV's DNN Super Resolution module and the pretrained FSRCNN model. It runs on the CPU, does not send your images to a server, and preserves PNG transparency.

## Setup

Use Python 3.9 or newer. From this project directory in PowerShell:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

If PowerShell blocks activation, run this command in that terminal once, then activate again:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

## Use

```powershell
python upscale.py .\input.jpg .\output.png --scale 3 --sharpen 0.75
```

The first use for each scale downloads the corresponding open FSRCNN weight to `models/` (the 3× model is about 39 KB). Later runs need no network connection. Available scale factors are `2`, `3`, and `4`.

```powershell
python upscale.py "C:\Photos\soft image.png" "C:\Photos\clear image.png" --scale 2
```

## Clarity controls

FSRCNN increases pixel density first. The result then receives a luminance-only unsharp mask to counter gentle optical blur and make edges look clearer without introducing coloured outlines.

- `--sharpen 0.75` is the balanced default. Try `0.35` for already-sharp photos and `1.10` for a soft photo. Avoid values above `1.25` unless the input is clearly out of focus; oversharpening makes halos and noise visible.
- `--blur-radius 1.2` controls the width of the blur being corrected. Use `0.7` for fine detail or `1.8` for broader lens softness.
- `--sharpen 0` disables sharpening, leaving AI super-resolution only.

Example for a visibly soft image:

```powershell
python upscale.py .\soft-photo.jpg .\clear-photo.png --scale 3 --sharpen 1.1 --blur-radius 1.6
```

The program validates file paths, image decoding, model downloads, model execution, format selection, and saving. Its Unicode-safe image I/O also handles Windows file names that `cv2.imread` can struggle with.

## Model choice

FSRCNN is a small pretrained super-resolution neural network and is a good CPU-first default. It improves detail reconstruction compared with conventional resizing but, like all small SR models, cannot reliably invent lost text or faces. The implementation follows OpenCV's `dnn_superres` API and the public FSRCNN TensorFlow weights.

## Cloud alternative — not suitable for the offline/free product

A cloud wrapper can avoid a local model download, but it changes the privacy and cost properties of this application. Hugging Face Inference Providers gives free accounts only a small monthly experimentation credit, and Replicate is usage-priced. Neither is a permanently free way to serve image super-resolution to many users. For the stated offline/no-paid-feature requirement, the included local OpenCV approach is the appropriate production path.

If you nevertheless want a cloud proof of concept, deploy a public Real-ESRGAN Space or endpoint and call its documented HTTP route from your backend. Keep the provider token on the backend — never embed it in the web client. Expect rate limits, account requirements, and charges once any free credit is exhausted.

## Sources

- [OpenCV DNN Super Resolution tutorial](https://docs.opencv.org/5.0/tutorials_contrib/dnn_superres/upscale_image_single/upscale_image_single.html)
- [OpenCV `DnnSuperResImpl` reference](https://docs.opencv.org/4.11.0/d8/d11/classcv_1_1dnn__superres_1_1DnnSuperResImpl.html)
- [FSRCNN pretrained TensorFlow weights](https://github.com/Saafke/FSRCNN_Tensorflow/tree/master/models)
- [Hugging Face Inference Providers pricing](https://huggingface.co/docs/inference-providers/pricing)
- [Replicate pricing](https://replicate.com/pricing)
