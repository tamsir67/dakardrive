/**
 * Géorepérage Sénégal : zones de circulation autorisées et postes frontières sensibles.
 * Source unique de vérité, exposée au frontend par GET /api/v1/geo/zones.
 */
export interface Zone { id: string; name: string; lat: number; lng: number; radiusKm: number; color: string }
export interface Border { id: string; name: string; lat: number; lng: number }

export const AUTHORIZED_ZONES: Zone[] = [
  { id: 'zone-dakar', name: 'Grand Dakar & Almadies', lat: 14.7167, lng: -17.4677, radiusKm: 32, color: '#047857' },
  { id: 'zone-aibd', name: 'AIBD & Diamniadio', lat: 14.6708, lng: -17.0731, radiusKm: 28, color: '#0284c7' },
  { id: 'zone-saly', name: 'Saly, Somone & Petite Côte', lat: 14.4439, lng: -16.9886, radiusKm: 35, color: '#0d9488' },
  { id: 'zone-thies', name: 'Thiès', lat: 14.791, lng: -16.9256, radiusKm: 25, color: '#7c3aed' },
  { id: 'zone-saint-louis', name: 'Saint-Louis', lat: 16.0179, lng: -16.4896, radiusKm: 22, color: '#b45309' },
];

export const BORDER_CHECKPOINTS: Border[] = [
  { id: 'brd-rosso', name: 'Poste frontière de Rosso (Mauritanie)', lat: 16.4225, lng: -15.805 },
  { id: 'brd-karang', name: 'Poste frontière de Karang (Gambie)', lat: 13.6003, lng: -16.4253 },
  { id: 'brd-kidira', name: 'Poste frontière de Kidira (Mali)', lat: 14.4561, lng: -12.2156 },
  { id: 'brd-kalifourou', name: 'Poste frontière de Kalifourou (Guinée)', lat: 12.6689, lng: -13.6667 },
];

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export type RecommendedAction = 'NOMINAL' | 'WARNING_ZONE_EXIT' | 'CRITICAL_BORDER_PROXIMITY';

export interface GeofenceResult {
  inAuthorizedZone: boolean;
  zoneName: string | null;
  nearestBorder: { name: string; distanceKm: number };
  borderWarning: boolean;
  recommendedAction: RecommendedAction;
}

export function evaluatePosition(lat: number, lng: number, borderAlertRadiusKm: number): GeofenceResult {
  const zone = AUTHORIZED_ZONES.find((z) => haversineKm(lat, lng, z.lat, z.lng) <= z.radiusKm) ?? null;
  let nearest = { name: '', distanceKm: Number.POSITIVE_INFINITY };
  for (const b of BORDER_CHECKPOINTS) {
    const d = haversineKm(lat, lng, b.lat, b.lng);
    if (d < nearest.distanceKm) nearest = { name: b.name, distanceKm: Math.round(d * 10) / 10 };
  }
  const borderWarning = nearest.distanceKm <= borderAlertRadiusKm;
  return {
    inAuthorizedZone: Boolean(zone),
    zoneName: zone?.name ?? null,
    nearestBorder: nearest,
    borderWarning,
    recommendedAction: borderWarning ? 'CRITICAL_BORDER_PROXIMITY' : zone ? 'NOMINAL' : 'WARNING_ZONE_EXIT',
  };
}
