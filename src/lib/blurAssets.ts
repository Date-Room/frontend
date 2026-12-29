/**
 * Where the background blur's own files live. The code (WebAssembly) is served
 * from this site: see `blurAssets` in vite.config.ts, which copies it from the
 * installed package, so the version here must match the installed one. The
 * model is data from Google's MediaPipe, pinned to version 1. Neither is
 * fetched until someone switches the blur on.
 */
export const BLUR_VERSION = "0.10.14";
export const BLUR_ASSETS = `/blur/${BLUR_VERSION}`;
export const BLUR_MODEL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite";
