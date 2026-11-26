import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'GREED: The Last Fortune',
    short_name: 'GREED',
    description: 'A cinematic first-person survival thriller.',
    start_url: '/',
    display: 'standalone',
    background_color: '#0c1110',
    theme_color: '#0c1110',
  }
}
