import { AlertTriangle, CheckCircle2, LocateFixed, Pause, Play, RefreshCw, Square } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { stopName } from '../data'
import { postJson } from '../lib/api'
import type { Journey, Lang, PlanInput } from '../lib/engine'
import { speakText } from '../lib/voice'
import { Button } from './Button'

type ProgressResponse = {
  ok: boolean
  trackingSource: string
  vehicleGpsConnected: boolean
  nearestStopId: string
  nearestStopDistanceMeters: number
  nextStopId: string | null
  remainingMeters: number | null
  progressPercent: number
  deviated: boolean
  approachingDestination: boolean
  suggestedAction: 'continue' | 'replan' | 'complete'
}

type ReplanResponse = {
  ok: boolean
  options?: {
    id: string
    totalMinutes: number
    totalFare: number
    walkingMeters: number
    transfers: number
    accessibilityStatus: string
  }[]
}

/**
 * Privacy-first live user GPS journey tracker.
 * Runs ONLY when the user explicitly clicks Start journey.
 * Clearly separates device GPS from operator vehicle GPS.
 */
export function LiveJourneyTracker({
  journey,
  input,
  lang,
}: {
  journey: Journey
  input: PlanInput
  lang: Lang
}) {
  const [status, setStatus] = useState<'idle' | 'tracking' | 'paused' | 'ended'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [progress, setProgress] = useState<ProgressResponse | null>(null)
  const [replanLoading, setReplanLoading] = useState(false)
  const [replanOption, setReplanOption] = useState<NonNullable<ReplanResponse['options']>[number] | null>(null)
  const watchIdRef = useRef<number | null>(null)

  const clearWatch = () => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current)
      watchIdRef.current = null
    }
  }

  useEffect(() => {
    return () => clearWatch()
  }, [])

  useEffect(() => {
    // Reset tracker if user picks a different journey.
    clearWatch()
    setStatus('idle')
    setProgress(null)
    setReplanOption(null)
    setError(null)
  }, [journey.id])

  const sendProgress = async (lat: number, lng: number) => {
    const res = await postJson<ProgressResponse>('/api/journey/progress', {
      lat,
      lng,
      stopIds: journey.stopIds.length ? journey.stopIds : [input.fromId, input.toId],
    })
    if (res.ok) {
      setProgress(res.data)
      if (res.data.deviated) {
        speakText('You appear off the planned route. Replanning option is available.', lang)
      } else if (res.data.approachingDestination) {
        speakText(`Approaching your destination, ${stopName(input.toId, lang)}.`, lang)
      }
    }
  }

  const startTracking = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setError('GPS location is not available on this device/browser.')
      return
    }
    setError(null)
    setStatus('tracking')
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void sendProgress(pos.coords.latitude, pos.coords.longitude)
      },
      (err) => {
        setError(err.message || 'Could not access location. Please allow GPS permission.')
        setStatus('paused')
        clearWatch()
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 },
    )
  }

  const pauseTracking = () => {
    clearWatch()
    setStatus('paused')
  }

  const endTracking = () => {
    clearWatch()
    setStatus('ended')
  }

  const handleReplan = async () => {
    setReplanLoading(true)
    setError(null)
    const fromStop = progress?.nearestStopId || input.fromId
    const res = await postJson<ReplanResponse>('/api/journey/replan', {
      fromId: fromStop === input.toId ? input.fromId : fromStop,
      toId: input.toId,
      time: input.time,
      profile: input.profile,
      budget: input.budget,
      maxWalk: input.maxWalk,
    })
    setReplanLoading(false)
    if (res.ok && res.data.options?.length) {
      setReplanOption(res.data.options[0])
    } else {
      setError('No alternative route found right now with your current constraints.')
    }
  }

  return (
    <section
      aria-label="Live journey tracking"
      className="rounded-[var(--radius-md)] border border-line bg-panel p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <LocateFixed className="size-4 text-pine" aria-hidden />
          <h4 className="text-sm font-semibold text-ink">Live Journey Tracking</h4>
        </div>
        <span className="rounded-full border border-line-strong bg-well px-2.5 py-0.5 text-[11px] font-medium text-body">
          User GPS · Vehicle GPS not connected
        </span>
      </div>

      <p className="mt-1.5 text-xs text-faint">
        Location is checked only while you start tracking. Your GPS history is not saved by the server.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {status !== 'tracking' ? (
          <Button
            type="button"
            variant="pine"
            size="sm"
            icon={<Play className="size-4" aria-hidden />}
            onClick={startTracking}
          >
            {status === 'paused' ? 'Resume journey' : status === 'ended' ? 'Restart tracking' : 'Start live tracking'}
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            icon={<Pause className="size-4" aria-hidden />}
            onClick={pauseTracking}
          >
            Pause
          </Button>
        )}
        {(status === 'tracking' || status === 'paused') && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={<Square className="size-4" aria-hidden />}
            onClick={endTracking}
          >
            End journey
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          loading={replanLoading}
          icon={<RefreshCw className="size-4" aria-hidden />}
          onClick={handleReplan}
        >
          Replan alternative
        </Button>
      </div>

      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-[var(--radius-sm)] bg-danger-fill p-2.5 text-xs text-danger">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}

      {progress && (
        <div role="status" className="mt-3 rounded-[var(--radius-sm)] bg-well p-3 text-xs text-body">
          <div className="flex items-center justify-between font-medium text-ink">
            <span>Progress: {progress.progressPercent}%</span>
            <span>
              {progress.remainingMeters !== null ? `${progress.remainingMeters} m remaining` : ''}
            </span>
          </div>
          <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-line">
            <div
              className="h-full rounded-full bg-pine transition-all"
              style={{ width: `${Math.max(4, Math.min(100, progress.progressPercent))}%` }}
            />
          </div>
          <p className="mt-2">
            Nearest stop: <strong>{stopName(progress.nearestStopId, lang)}</strong> ({progress.nearestStopDistanceMeters} m away)
            {progress.nextStopId && (
              <>
                {' '}· Next: <strong>{stopName(progress.nextStopId, lang)}</strong>
              </>
            )}
          </p>
          {progress.deviated && (
            <p className="mt-1.5 flex items-center gap-1.5 font-medium text-amber-ink">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
              You seem off the planned route. Tap &ldquo;Replan alternative&rdquo; for updated options.
            </p>
          )}
          {progress.approachingDestination && (
            <p className="mt-1.5 flex items-center gap-1.5 font-medium text-pine">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden />
              Approaching your destination.
            </p>
          )}
        </div>
      )}

      {replanOption && (
        <div className="mt-3 rounded-[var(--radius-sm)] border border-pine/40 bg-raise p-3 text-xs text-body">
          <p className="font-semibold text-ink">Suggested alternative (requires your confirmation)</p>
          <p className="mt-1">
            {replanOption.totalMinutes} min · ₹{replanOption.totalFare} · {replanOption.walkingMeters} m walk ·{' '}
            {replanOption.transfers} transfer(s) · Accessibility: {replanOption.accessibilityStatus}
          </p>
        </div>
      )}
    </section>
  )
}
