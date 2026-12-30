export { STOPS, stopById, stopName } from './stops'
export type { Stop, Tri, DataType } from './stops'
export { ROUTES, routeById } from './routes'
export type { BusRoute, RouteStop } from './routes'
export { CONFIG, PROFILES, profileById } from './config'
export type { Profile, ProfileId, Priority } from './config'

export const BRAND = {
  name: 'ApnaRoute',
  tagline: 'Your City. Your Route. Your Journey.',
  description:
    'ApnaRoute is an AI-powered, inclusive urban mobility platform designed for commuters in Chhatrapati Sambhajinagar. It helps students, elderly citizens, persons with disabilities and everyday commuters discover and compare suitable journeys based on travel time, cost, walking distance, connectivity and individual accessibility requirements.',
  city: 'Chhatrapati Sambhajinagar',
  email: 'hello@apnaroute.example',
}

export const DATA_STATUS = [
  { id: 'demo', label: 'Demo', meaning: 'Sample data made for this prototype. Not verified.' },
  { id: 'estimated', label: 'Estimated', meaning: 'Calculated by ApnaRoute from distance, speed or frequency.' },
  { id: 'unavailable', label: 'Unavailable', meaning: 'No reliable information is available.' },
  { id: 'outdated', label: 'Outdated', meaning: 'The information needs a fresh check.' },
] as const
