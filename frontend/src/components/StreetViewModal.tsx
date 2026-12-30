import { createPortal } from 'react-dom'
import { ExternalLink, Info, MapPin, RotateCcw, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getStreetViewInfo } from '@/lib/mapConfig'

interface StreetViewModalProps {
  lat: number
  lng: number
  label: string
  inline?: boolean
  onZoomToStreet?: () => void
  onResetTerrain?: () => void
  onClose: () => void
}

export function StreetViewModal({
  lat,
  lng,
  label,
  inline = false,
  onZoomToStreet,
  onResetTerrain,
  onClose,
}: StreetViewModalProps) {
  const sv = getStreetViewInfo(lat, lng)

  const panel = (
    <Card
      className={
        inline
          ? 'w-full max-w-sm border-sky-500/50 bg-slate-950/95 shadow-2xl'
          : 'my-auto w-full max-w-2xl max-h-[90vh] overflow-y-auto border-sky-500/45 shadow-2xl'
      }
    >
      <CardHeader className="pb-2 flex flex-row items-start justify-between gap-2 space-y-0">
        <div className="min-w-0">
          <CardTitle className="text-xs sm:text-sm flex flex-wrap items-center gap-1.5">
            <span className="truncate">Street View — {label}</span>
            <Badge variant={sv.configured ? 'success' : 'warning'} className="text-[9px]">
              {sv.configured ? sv.providerLabel : 'In-Map Street Zoom'}
            </Badge>
          </CardTitle>
          <CardDescription className="font-mono text-[10px]">
            {lat.toFixed(5)}°N, {lng.toFixed(5)}°E · Inside website map
          </CardDescription>
        </div>
        <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {sv.configured && sv.embedUrl ? (
          <iframe
            title={`Street View ${label}`}
            src={sv.embedUrl}
            className={`w-full rounded-lg border border-slate-800 bg-slate-950 ${inline ? 'h-[210px]' : 'h-[360px]'}`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
          />
        ) : (
          <div className="rounded-lg border border-sky-500/30 bg-slate-900/90 p-3 text-[11px] text-slate-200 space-y-2">
            <div className="flex items-start gap-2 font-semibold text-sky-300">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              No-Key In-Map Street View Mode
            </div>
            <p className="text-[10px] leading-relaxed text-slate-300">
              Use <strong>Zoom to Street Level</strong> below to inspect actual streets, junctions &amp; shelter access right inside this map (no API key required).
              For 360° Google Street View panoramas embedded here, add <code className="text-sky-300">VITE_GOOGLE_MAPS_API_KEY</code> to <code className="text-sky-300">frontend/.env</code>.
            </p>
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {onZoomToStreet && (
                <Button size="sm" className="h-7 text-[10px]" onClick={onZoomToStreet}>
                  <MapPin className="h-3 w-3" /> Zoom to Street Level (z17)
                </Button>
              )}
              {onResetTerrain && (
                <Button size="sm" variant="outline" className="h-7 text-[10px]" onClick={onResetTerrain}>
                  <RotateCcw className="h-3 w-3" /> Back to Terrain
                </Button>
              )}
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <a
            href={sv.externalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-sky-400 hover:text-sky-300"
          >
            <ExternalLink className="h-3 w-3" />
            {sv.configured ? 'Open full panorama' : 'Community Mapillary (optional)'}
          </a>
          <Button variant="outline" size="sm" className="h-6 text-[10px]" onClick={onClose}>
            Close
          </Button>
        </div>
      </CardContent>
    </Card>
  )

  if (inline) {
    return (
      <div className="pointer-events-auto absolute bottom-12 right-3 z-[450] w-[calc(100%-24px)] max-w-sm">
        {panel}
      </div>
    )
  }

  return createPortal(
    <div className="fixed inset-0 z-[2000] flex items-center justify-center overflow-y-auto bg-slate-950/80 p-4 backdrop-blur-xs">
      {panel}
    </div>,
    document.body,
  )
}
