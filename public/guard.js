// Loaded before the app bundle. A broken import cannot disable the trial watchdog.
;(function () {
  var params = new URLSearchParams(location.search)
  var token = params.get('forestTrial')
  if (!token || !/^[a-f0-9-]{36}$/.test(token)) return
  var elapsed = 0
  var last = Date.now()
  var finished = false
  function abort() {
    if (finished) return
    finished = true
    location.replace(
      '/?view=' + (params.get('view') === 'parent' ? 'parent' : 'play') + '&forestBack=' + token,
    )
  }
  function tick() {
    var now = Date.now()
    if (!document.hidden) elapsed += Math.min(now - last, 1000)
    last = now
    if (elapsed >= 15000) abort()
  }
  var timer = setInterval(tick, 250)
  function onError(event) {
    if (event.target instanceof HTMLScriptElement || event.error) abort()
  }
  window.addEventListener('error', onError, true)
  window.addEventListener('forest-boot-failed', abort, { once: true })
  window.addEventListener(
    'forest-boot-ok',
    function () {
      finished = true
      clearInterval(timer)
      window.removeEventListener('error', onError, true)
    },
    { once: true },
  )
})()
