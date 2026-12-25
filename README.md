# PixelLift

An image upscaler with two parts that work separately.

- **`upscale.py`** is a command-line tool that enlarges images 2x, 3x or 4x with the FSRCNN neural network through OpenCV. It runs on the CPU and keeps PNG transparency.
- **The web page** (`index.html`) resizes images and video in the browser, with optional sharpening for images. It does not use the FSRCNN model.

Your files are not uploaded to a server by either part.

## Command line

You need Python 3.9 or newer.

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python upscale.py .\input.jpg .\output.png --scale 3
```

The first run at each scale downloads a small model file into `models/`. Later runs work offline.

## Web page

Open `index.html` in a browser and drop in a file.

## Limitation

Upscaling cannot recover text or faces that the original image does not contain.

## Credit

Model weights: [Saafke/FSRCNN_Tensorflow](https://github.com/Saafke/FSRCNN_Tensorflow)
