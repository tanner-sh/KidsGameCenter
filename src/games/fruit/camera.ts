import loader from '@mediapipe/tasks-vision/vision_wasm_module_internal.js?url'
import wasm from '@mediapipe/tasks-vision/vision_wasm_module_internal.wasm?url'
import { tracker } from './tracking'
export function camera(
  video: HTMLVideoElement,
  receive: (points: ReturnType<ReturnType<typeof tracker>>) => void,
  fail: (text: string) => void,
) {
  let stream: MediaStream | undefined,
    worker: Worker | undefined,
    closed = false,
    frame = 0,
    timeout = 0
  const track = tracker()
  function close() {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    cancelAnimationFrame(frame)
    worker?.terminate()
    stream?.getTracks().forEach((t) => t.stop())
    video.srcObject = null
  }
  function error(text = '手势识别暂不可用，请试试触屏') {
    if (closed) return
    close()
    fail(text)
  }
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) return error('摄像头需要 HTTPS 或本机浏览器')
    const media = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    })
    if (closed) {
      media.getTracks().forEach((t) => t.stop())
      return
    }
    stream = media
    stream.getVideoTracks()[0].onended = () => error('摄像头已断开')
    video.srcObject = stream
    await video.play()
    if (closed) return
    worker = new Worker(new URL('./hands.worker.ts', import.meta.url), { type: 'module' })
    let busy = false,
      last = -100
    async function pump(t: number) {
      if (closed) return
      frame = requestAnimationFrame(pump)
      if (busy || video.readyState < 2 || t - last < 40) return
      last = t
      busy = true
      try {
        const bitmap = await createImageBitmap(video)
        if (closed) {
          bitmap.close()
          return
        }
        worker!.postMessage({ bitmap, time: t }, [bitmap])
      } catch {
        error()
      }
    }
    worker.onmessage = ({ data }) => {
      if (closed) return
      if (data.error) {
        console.warn(data.error)
        error()
        return
      }
      clearTimeout(timeout)
      timeout = window.setTimeout(() => error('手势识别超时'), 10000)
      if (data.ready) {
        receive([])
        frame = requestAnimationFrame(pump)
      } else {
        busy = false
        receive(track(data.landmarks, data.time))
      }
    }
    worker.onerror = () => error()
    timeout = window.setTimeout(() => error('模型加载超时，请检查连接'), 30000)
    worker.postMessage({ loader, wasm })
  }
  void start().catch((e) => error(e.name === 'NotAllowedError' ? '未获得摄像头权限' : '无法打开摄像头'))
  return close
}
