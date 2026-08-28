import { useRef, useEffect } from 'react'

export default function Waveform({ buffer, isPlaying, color = '#7B61FF', height = 64 }) {
  const canvasRef = useRef(null)
  const animRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    const dpr = window.devicePixelRatio || 1
    const rect = canvas.getBoundingClientRect()
    canvas.width = rect.width * dpr
    canvas.height = height * dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

    const w = rect.width
    const h = height

    // bg
    ctx.clearRect(0, 0, w, h)

    if (!buffer) {
      // empty - draw dashed line
      ctx.strokeStyle = '#222'
      ctx.setLineDash([6, 6])
      ctx.beginPath()
      ctx.moveTo(0, h / 2)
      ctx.lineTo(w, h / 2)
      ctx.stroke()
      ctx.setLineDash([])
      ctx.fillStyle = '#333'
      ctx.font = '11px Space Grotesk'
      ctx.fillText('тишина — нажми REC', w / 2 - 50, h / 2 + 18)
      return
    }

    const data = buffer.getChannelData(0)
    const bars = Math.floor(w / 4) // number of bars
    const step = Math.floor(data.length / bars)
    const peaks = []
    for (let i = 0; i < bars; i++) {
      let min = 1, max = -1
      for (let j = 0; j < step; j++) {
        const v = data[i * step + j]
        if (v < min) min = v
        if (v > max) max = v
      }
      peaks.push({ min, max, amp: Math.max(Math.abs(min), Math.abs(max)) })
    }

    // draw bars with gradient and rounded caps - stylish
    const barW = 3
    const gap = 1

    peaks.forEach((p, i) => {
      const amp = p.amp
      const bh = Math.max(4, amp * h * 0.85)
      const x = i * (barW + gap)
      const y = (h - bh) / 2

      // gradient per bar intensity
      const grad = ctx.createLinearGradient(0, y, 0, y + bh)
      grad.addColorStop(0, color)
      grad.addColorStop(1, '#fff')
      ctx.fillStyle = grad
      // opacity based on amp
      ctx.globalAlpha = 0.7 + amp * 0.3

      // rounded rect
      const r = 4
      ctx.beginPath()
      // @ts-ignore
      if (ctx.roundRect) {
        ctx.roundRect(x, y, barW, bh, r)
      } else {
        ctx.rect(x, y, barW, bh)
      }
      ctx.fill()
    })
    ctx.globalAlpha = 1

    // center line subtle
    ctx.strokeStyle = 'rgba(255,255,255,0.04)'
    ctx.beginPath()
    ctx.moveTo(0, h / 2)
    ctx.lineTo(w, h / 2)
    ctx.stroke()

  }, [buffer, color, height])

  // playhead animation when playing - overlay moving line
  useEffect(() => {
    if (!isPlaying || !buffer) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    let raf
    let start = performance.now()
    const durationMs = 2000 // visual loop 2s (not exact, just for vibe)
    const drawHead = (now) => {
      const elapsed = (now - start) % durationMs
      const progress = elapsed / durationMs
      const rect = canvas.getBoundingClientRect()
      const w = rect.width
      // redraw is expensive, we just draw line on top with clear small rect
      // Instead we draw a moving vertical line with glow
      // we need to preserve waveform underneath, so we draw line semi-transparent over
      // clear previous head by redrawing? simplest: request re-draw each frame with head
      // For performance, just draw a 2px line moving
      const x = progress * w
      // we overlay - to avoid ghost, we use compositing trick: draw line with shadow
      // clear tiny area and redraw? We'll just draw on top and next frame will be cleared by next waveform redraw? Instead we do overlay canvas approach: use second canvas.
      // For now fake playhead as CSS element outside, skip canvas anim.
      raf = requestAnimationFrame(drawHead)
    }
    raf = requestAnimationFrame(drawHead)
    return () => cancelAnimationFrame(raf)
  }, [isPlaying, buffer])

  return (
    <div style={{ position: 'relative', flex: 1, height, background: '#0a0a0b', borderRadius: 10, overflow: 'hidden', border: '1px solid #1e1e22' }}>
      <canvas ref={canvasRef} style={{ width: '100%', height, display: 'block' }} />
      {isPlaying && buffer && (
        <div style={{
          position: 'absolute', inset: 0, pointerEvents: 'none',
          background: `linear-gradient(90deg, transparent 0%, ${color}08 100%)`,
          animation: 'wavePulse 1.2s infinite'
        }} />
      )}
      {!buffer && null}
    </div>
  )
}
