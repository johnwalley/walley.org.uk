'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import clsx from 'clsx'

import { HEIGHT } from './fluid'
import {
  MAX_FLOW_SPEED,
  VIEW_COLORS,
  RowingRenderer,
  stroke,
  type RowingView,
} from './renderer'
import type { RowingCommand, RowingUpdate } from './rowing.worker'

const motionQuery = '(prefers-reduced-motion: reduce)'

function subscribeMotion(callback: () => void) {
  const media = window.matchMedia(motionQuery)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

const prefersReducedMotion = () => window.matchMedia(motionQuery).matches
const serverReducedMotion = () => true

interface Controller {
  setPlaying: (playing: boolean) => void
  setView: (view: RowingView) => void
  restart: () => void
}

const buttonClass =
  'inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-500 disabled:opacity-50'
const secondaryClass =
  'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-700'

export function RowingPuddles() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const controller = useRef<Controller | null>(null)
  const [view, setView] = useState<RowingView>('velocity')
  const [playingOverride, setPlayingOverride] = useState<boolean | null>(null)
  const [failed, setFailed] = useState(false)
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    prefersReducedMotion,
    serverReducedMotion,
  )
  const playing = playingOverride ?? !reducedMotion

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    const renderer = new RowingRenderer(element)
    const worker = new Worker(new URL('./rowing.worker.ts', import.meta.url), {
      type: 'module',
    })
    let revision = 0
    let visible = false
    let wantsToPlay = false
    let effectivePlaying = false
    const send = (message: RowingCommand) => worker.postMessage(message)

    const syncPlaying = () => {
      const next = visible && wantsToPlay && !document.hidden
      if (next !== effectivePlaying) {
        effectivePlaying = next
        send({ type: 'running', value: next })
      }
    }

    worker.onmessage = ({ data }: MessageEvent<RowingUpdate>) => {
      if (data.revision !== revision) return
      if (data.type === 'frame') renderer.update(data.frame, data.step)
      else if (data.type === 'reset') renderer.reset()
      else setFailed(true)
    }
    worker.onerror = () => setFailed(true)

    const intersection = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      syncPlaying()
    })
    intersection.observe(element)
    const resize = new ResizeObserver(() => renderer.requestRender())
    resize.observe(element)
    document.addEventListener('visibilitychange', syncPlaying)

    controller.current = {
      setPlaying(value) {
        wantsToPlay = value
        syncPlaying()
      },
      setView(value) {
        renderer.setView(value)
      },
      restart() {
        renderer.reset()
        send({ type: 'restart', revision: ++revision })
      },
    }

    return () => {
      intersection.disconnect()
      resize.disconnect()
      document.removeEventListener('visibilitychange', syncPlaying)
      worker.terminate()
      renderer.dispose()
      controller.current = null
    }
  }, [])

  useEffect(() => {
    controller.current?.setPlaying(playing && !failed)
  }, [playing, failed])

  useEffect(() => {
    controller.current?.setView(view)
  }, [view])

  function restart() {
    controller.current?.restart()
    setPlayingOverride(true)
  }

  return (
    <figure className="not-prose my-8">
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-700 dark:bg-zinc-800">
        <canvas
          ref={canvas}
          role="img"
          aria-label={
            view === 'velocity'
              ? 'Water velocity field around a moving rowing blade, with arrows showing direction and colour showing speed'
              : 'Vorticity and velocity of water around a rowing blade, showing counter-rotating vortices'
          }
          className="block w-full"
          style={{
            aspectRatio: `${stroke.width} / ${HEIGHT}`,
            minHeight: 120,
            height: 'auto',
          }}
          width={stroke.width}
          height={HEIGHT}
        >
          Animated simulation of a rowing blade and its wake.
        </canvas>
        <div className="flex items-center justify-center gap-2 px-4 pt-3 text-xs text-zinc-500 dark:text-zinc-400">
          <span>{view === 'velocity' ? '0 m/s' : 'Clockwise'}</span>
          <div
            className="h-2 w-28 rounded-full border border-zinc-300 dark:border-zinc-600"
            style={{
              background: `linear-gradient(90deg, ${VIEW_COLORS[view].join(', ')})`,
            }}
            aria-hidden="true"
          />
          <span>
            {view === 'velocity' ? `${MAX_FLOW_SPEED} m/s` : 'Counterclockwise'}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-3">
          <div className="flex items-center gap-1">
            <button
              type="button"
              className={clsx(
                buttonClass,
                'bg-zinc-900 text-white hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300',
              )}
              onClick={() => setPlayingOverride(!playing)}
              disabled={failed}
            >
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              className={clsx(buttonClass, secondaryClass)}
              onClick={restart}
              disabled={failed}
            >
              Restart
            </button>
          </div>
          <div
            className="flex items-center gap-0.5 rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-900"
            role="group"
            aria-label="Visualisation view"
          >
            {(['velocity', 'vorticity'] as const).map((value) => (
              <button
                key={value}
                type="button"
                className={clsx(
                  buttonClass,
                  view === value
                    ? 'bg-white text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-100'
                    : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100',
                )}
                aria-pressed={view === value}
                onClick={() => setView(value)}
              >
                {value === 'velocity' ? 'Velocity' : 'Vorticity'}
              </button>
            ))}
          </div>
        </div>
      </div>
      {failed && (
        <figcaption
          className="mt-2 text-sm text-zinc-500 dark:text-zinc-400"
          role="status"
        >
          The simulation could not start in this browser.
        </figcaption>
      )}
    </figure>
  )
}

export default RowingPuddles
