import { HandLandmarker } from '@mediapipe/tasks-vision'
let detector: HandLandmarker
self.onmessage = async ({ data }) => {
  try {
    if (data.loader) {
      detector = await HandLandmarker.createFromOptions(
        { wasmLoaderPath: data.loader, wasmBinaryPath: data.wasm },
        {
          baseOptions: {
            modelAssetPath: import.meta.env.DEV
              ? '/hands/hand.task'
              : new URL('../hands/hand.task', self.location.href).href,
          },
          runningMode: 'VIDEO',
          numHands: 2,
          minTrackingConfidence: 0.55,
        },
      )
      self.postMessage({ ready: true })
    } else {
      const { landmarks } = detector.detectForVideo(data.bitmap, data.time)
      self.postMessage({ landmarks, time: data.time })
    }
  } catch (e) {
    self.postMessage({ error: String(e) })
  } finally {
    data.bitmap?.close()
  }
}
