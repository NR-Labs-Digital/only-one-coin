import { PageSkeleton } from '@/components/page-skeleton'

/**
 * The instant answer to a click inside the shell (OOC-223): the layout around
 * this segment stays on screen and only the content waits for the server.
 */
export default function Loading() {
  return <PageSkeleton />
}
